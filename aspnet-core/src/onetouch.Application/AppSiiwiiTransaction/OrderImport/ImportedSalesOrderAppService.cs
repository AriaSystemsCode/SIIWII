using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Transactions;
using Abp.Authorization;
using Abp.Domain.Repositories;
using Abp.Domain.Uow;
using Abp.UI;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Newtonsoft.Json.Linq;
using onetouch.AppContacts;
using onetouch.AppItems;
using onetouch.AppItems.Mcp;
using onetouch.AppSiiwiiTransaction.Dtos;
using onetouch.AppSiiwiiTransaction.OrderImport;
using onetouch.Authorization;

namespace onetouch.AppSiiwiiTransaction
{
    [AbpAuthorize(AppPermissions.Pages_AppSiiwiiTransactions)]
    public class ImportedSalesOrderAppService : onetouchAppServiceBase, IImportedSalesOrderAppService
    {
        private readonly IRepository<AppItem, long> _items;
        private readonly IRepository<AppContact, long> _contacts;
        private readonly IRepository<AppTransactionHeaders, long> _headers;
        private readonly IAppTransactionAppService _transactions;
        private readonly ICatalogMcpToolExecutor _catalog;
        private readonly IMemoryCache _cache;

        public ImportedSalesOrderAppService(IRepository<AppItem, long> items,
            IRepository<AppContact, long> contacts, IRepository<AppTransactionHeaders, long> headers,
            IAppTransactionAppService transactions,
            ICatalogMcpToolExecutor catalog, IMemoryCache cache)
        {
            _items = items;
            _contacts = contacts;
            _headers = headers;
            _transactions = transactions;
            _catalog = catalog;
            _cache = cache;
        }

        private sealed class Approval
        {
            public int TenantId { get; set; }
            public long UserId { get; set; }
            public string Hash { get; set; }
            public string WarningsHash { get; set; }
            public SemaphoreSlim Gate { get; } = new SemaphoreSlim(1, 1);
            public long? OrderId { get; set; }
        }

        private sealed class Prepared
        {
            public AppContact Buyer { get; set; }
            public AppContact Seller { get; set; }
            public string Role { get; set; }
            public List<(AppItem Root, AppItem Leaf, ImportedSalesOrderLine Line)> Lines { get; } = new();
            public List<string> Warnings { get; } = new();
        }

        private static string Hash(ImportedSalesOrderInput order) =>
            Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(order))));

        public async Task<List<ImportedOrderVariant>> GetVariantsAsync(string code)
        {
            var root = await ResolveRoot(code);
            var leaves = await GetLeaves(root);
            return leaves.Where(x => x.Id != root.Id).Select(x => new ImportedOrderVariant
            {
                Id = x.Id, Code = x.Code, Name = x.Name, StockAvailability = x.StockAvailability
            }).ToList();
        }

        public async Task<ImportedOrderApproval> ApproveAsync(ImportedSalesOrderInput order)
        {
            var prepared = await Prepare(order);
            var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
            _cache.Set("import-approval:" + token, new Approval
            {
                TenantId = AbpSession.TenantId.Value, UserId = AbpSession.UserId.Value, Hash = Hash(order),
                WarningsHash = JsonSerializer.Serialize(prepared.Warnings)
            }, TimeSpan.FromMinutes(20));
            return new ImportedOrderApproval { Token = token, Warnings = prepared.Warnings };
        }

        public async Task<long> CreateAsync(ImportedOrderCreateInput input)
        {
            if (input?.Order == null || string.IsNullOrWhiteSpace(input.Token) ||
                !_cache.TryGetValue<Approval>("import-approval:" + input.Token, out var approval) ||
                approval == null || approval.TenantId != AbpSession.TenantId || approval.UserId != AbpSession.UserId ||
                approval.Hash != Hash(input.Order))
                throw new UserFriendlyException("Approval expired or the order changed. Approve it again.");

            await approval.Gate.WaitAsync();
            try
            {
                if (approval.OrderId.HasValue) return approval.OrderId.Value;
                using (var unit = UnitOfWorkManager.Begin(TransactionScopeOption.RequiresNew))
                {
                    var prepared = await Prepare(input.Order);
                    if (approval.WarningsHash != JsonSerializer.Serialize(prepared.Warnings))
                        throw new UserFriendlyException("Catalog information changed. Review and approve the order again.");
                    var code = await _transactions.GetNextOrderNumber("SO");
                    if (string.IsNullOrWhiteSpace(code) || await _headers.GetAll().AnyAsync(x => x.Code == code))
                        throw new UserFriendlyException("The next sales order number is already in use. Finish the existing order and try again.");
                    var order = input.Order;
                    var date = DateTime.TryParseExact(order.OrderDate, "yyyy-MM-dd", CultureInfo.InvariantCulture,
                        DateTimeStyles.None, out var parsed) ? parsed : DateTime.Today;
                    var id = await _transactions.CreateOrEdit(new CreateOrEditAppTransactionsDto
                    {
                        Code = code, TransactionType = TransactionType.SalesOrder,
                        BuyerCompanySSIN = prepared.Buyer.SSIN, BuyerCompanyName = prepared.Buyer.Name,
                        SellerCompanySSIN = prepared.Seller.SSIN, SellerCompanyName = prepared.Seller.Name,
                        BuyerContactName = order.BuyerContactName, BuyerContactEMailAddress = order.BuyerEmail,
                        SellerContactName = order.SellerContactName, SellerContactEMailAddress = order.SellerEmail,
                        EnteredByUserRole = prepared.Role, PriceLevel = "MSRP",
                        CurrencyId = prepared.Buyer.CurrencyId, CurrencyCode = order.CurrencyCode,
                        Reference = string.IsNullOrWhiteSpace(order.Reference) ? order.OrderNumber : order.Reference,
                        EnteredDate = date, StartDate = date, CompleteDate = date.AddDays(30), AvailableDate = date.AddDays(30),
                        AppTransactionsDetails = new List<AppTransactionsDetailDto>(),
                        AppTransactionContacts = new List<AppTransactionContactDto>()
                    });
                    foreach (var entry in prepared.Lines)
                    {
                        var line = entry.Line;
                        if (string.IsNullOrWhiteSpace(entry.Leaf.SSIN))
                            throw new UserFriendlyException("The selected product has no SIIWII catalog identity.");
                        var added = await _transactions.AddVariationToTransaction(new AddVariationToInputDto
                        {
                            TransactionId = id,
                            TransactionType = TransactionType.SalesOrder,
                            VariationSSIN = entry.Leaf.SSIN,
                            Qty = (int)line.Quantity,
                            Price = line.UnitPrice
                        });
                        if (!added)
                            throw new UserFriendlyException($"The transaction service could not add {entry.Leaf.Code}. No order was saved.");
                    }
                    await unit.CompleteAsync();
                    approval.OrderId = id;
                    return id;
                }
            }
            finally { approval.Gate.Release(); }
        }

        private async Task<AppItem> ResolveRoot(string code)
        {
            if (string.IsNullOrWhiteSpace(code)) throw new UserFriendlyException("Enter an exact shared product code.");
            var result = await _catalog.ExecuteAsync("validate_product", new JObject { ["code"] = code.Trim() });
            var id = result.Data?["product"]?.Value<long?>("id");
            if (result.IsError || result.Data?.Value<bool>("exactMatch") != true || !id.HasValue)
                throw new UserFriendlyException("Every line needs an exact shared product match.");
            var root = await _items.GetAll().AsNoTracking().Include(x => x.EntityFk).FirstOrDefaultAsync(x =>
                x.Id == id.Value && x.TenantId == AbpSession.TenantId && x.ParentId == null);
            return root ?? throw new UserFriendlyException("The shared product is no longer available.");
        }

        private async Task<List<AppItem>> GetLeaves(AppItem root)
        {
            var current = new List<AppItem> { root };
            var leaves = new List<AppItem>();
            for (int depth = 0; current.Count > 0 && depth < 6; depth++)
            {
                var ids = current.Select(x => x.Id).ToList();
                var children = await _items.GetAll().AsNoTracking().Include(x => x.EntityFk)
                    .Where(x => x.TenantId == AbpSession.TenantId && x.ParentId.HasValue && ids.Contains(x.ParentId.Value))
                    .Take(501).ToListAsync();
                if (children.Count > 500) throw new UserFriendlyException("This product has too many variations to import.");
                var parents = children.Where(x => x.ParentId.HasValue).Select(x => x.ParentId.Value).ToHashSet();
                leaves.AddRange(current.Where(x => !parents.Contains(x.Id)));
                current = children;
            }
            if (current.Count > 0) throw new UserFriendlyException("This product's variation hierarchy is too deep.");
            return leaves;
        }

        private async Task<AppContact> ResolveContact(string code, string name, string role)
        {
            code = code?.Trim();
            name = name?.Trim();
            var matches = await _contacts.GetAll().AsNoTracking().Where(x => x.TenantId == AbpSession.TenantId && x.ParentId == null &&
                ((!string.IsNullOrEmpty(code) && (x.Code == code || x.SSIN == code)) ||
                 (!string.IsNullOrEmpty(name) && x.Name == name))).ToListAsync();
            if (matches.Count != 1) throw new UserFriendlyException($"Select an unambiguous existing {role} account using its SIIWII company code and name.");
            if (!string.IsNullOrEmpty(code) && !string.Equals(matches[0].Code, code, StringComparison.OrdinalIgnoreCase)
                && !string.Equals(matches[0].SSIN, code, StringComparison.OrdinalIgnoreCase))
                throw new UserFriendlyException($"The {role} company code does not match the account name. Correct or clear the code.");
            return matches[0];
        }

        private async Task<Prepared> Prepare(ImportedSalesOrderInput order)
        {
            if (!AbpSession.TenantId.HasValue || !AbpSession.UserId.HasValue)
                throw new UserFriendlyException("A signed-in tenant user is required.");
            var roles = await _transactions.GetLoggedInTenantRoles();
            var sellerRole = roles.Any(x => string.Equals(x, "Seller", StringComparison.OrdinalIgnoreCase));
            var repRole = roles.Any(x => string.Equals(x, "Sales Rep", StringComparison.OrdinalIgnoreCase));
            if (!sellerRole && !repRole) throw new UserFriendlyException("This tenant cannot create sales orders.");
            if (order?.Items == null || order.Items.Count == 0 || order.Items.Count > 200)
                throw new UserFriendlyException("Add between 1 and 200 order lines.");
            var prepared = new Prepared();
            prepared.Buyer = await ResolveContact(order.BuyerCompanyCode, order.BuyerCompanyName, "buyer");
            prepared.Seller = await ResolveContact(order.SellerCompanyCode, order.SellerCompanyName, "seller");
            if (prepared.Buyer.Id == prepared.Seller.Id) throw new UserFriendlyException("Buyer and seller must be different accounts.");
            if (!repRole && !prepared.Seller.IsProfileData)
                throw new UserFriendlyException("The seller must be the current tenant's profile account.");
            prepared.Role = prepared.Seller.IsProfileData && sellerRole ? "I'm a Seller" : "I'm an Independent Sales Rep.";
            if (string.IsNullOrWhiteSpace(order.CurrencyCode) ||
                !string.Equals(order.CurrencyCode.Trim(), prepared.Buyer.CurrencyCode, StringComparison.OrdinalIgnoreCase))
                throw new UserFriendlyException("Order currency must match the buyer account currency.");
            if (!string.IsNullOrWhiteSpace(order.OrderDate) && !DateTime.TryParseExact(order.OrderDate, "yyyy-MM-dd",
                CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
                throw new UserFriendlyException("Use YYYY-MM-DD for the order date.");

            var roots = new Dictionary<string, (AppItem Root, List<AppItem> Leaves)>(StringComparer.OrdinalIgnoreCase);
            var prices = new Dictionary<long, decimal?>();
            foreach (var line in order.Items)
            {
                if (line == null || string.IsNullOrWhiteSpace(line.ItemCode) || line.Quantity <= 0 ||
                    line.Quantity != decimal.Truncate(line.Quantity) || line.Quantity > int.MaxValue ||
                    line.UnitPrice <= 0 || line.UnitPrice > 999999999999m || decimal.Round(line.UnitPrice, 3) != line.UnitPrice)
                    throw new UserFriendlyException("Each line needs an exact product code, a positive whole quantity and a positive price with at most three decimals.");
                if (line.Discount != 0)
                    throw new UserFriendlyException("Imported line discounts need review in the sales order editor. Clear the discount before creating this order.");
                if (line.Quantity * line.UnitPrice > 99999999999999.999m)
                    throw new UserFriendlyException("A line amount exceeds the supported sales order limit.");
                var key = line.ItemCode.Trim();
                if (!roots.TryGetValue(key, out var found))
                {
                    var root = await ResolveRoot(key);
                    found = (root, await GetLeaves(root));
                    roots[key] = found;
                }
                var leaf = found.Leaves.Count == 1 && found.Leaves[0].Id == found.Root.Id
                    ? found.Root : found.Leaves.SingleOrDefault(x => x.Id == line.VariantId);
                if (leaf == null) throw new UserFriendlyException($"Select a specific variation for {found.Root.Code}.");
                prepared.Lines.Add((found.Root, leaf, line));
                if (!prices.TryGetValue(found.Root.Id, out var catalogPrice))
                {
                    var details = await _catalog.ExecuteAsync("get_product_details", new JObject { ["code"] = found.Root.Code });
                    var options = (details.Data?["priceOptions"] as JArray)?.OfType<JObject>()
                        .Where(p => string.Equals(p.Value<string>("currencyCode"), order.CurrencyCode, StringComparison.OrdinalIgnoreCase)
                            && string.Equals(p.Value<string>("buyerSSIN"), prepared.Buyer.SSIN, StringComparison.OrdinalIgnoreCase)
                            && (string.IsNullOrEmpty(p.Value<string>("sellerSSIN")) ||
                                string.Equals(p.Value<string>("sellerSSIN"), prepared.Seller.SSIN, StringComparison.OrdinalIgnoreCase)))
                        .ToList() ?? new List<JObject>();
                    catalogPrice = options.Count == 1 ? options[0].Value<decimal?>("price") : null;
                    prices[found.Root.Id] = catalogPrice;
                }
                if (!catalogPrice.HasValue)
                    prepared.Warnings.Add($"{found.Root.Code}: buyer-specific price could not be confirmed. Review the document price.");
                else if (catalogPrice.Value != line.UnitPrice)
                    prepared.Warnings.Add($"{found.Root.Code}: document price {line.UnitPrice} differs from buyer price {catalogPrice.Value}.");
            }
            foreach (var group in prepared.Lines.GroupBy(x => x.Leaf.Id))
            {
                var requested = group.Sum(x => x.Line.Quantity);
                if (requested > group.First().Leaf.StockAvailability)
                    throw new UserFriendlyException($"Insufficient stock for {group.First().Leaf.Code}.");
            }
            prepared.Warnings.Add("The sales order will use the prices shown in the draft.");
            if (string.IsNullOrWhiteSpace(order.OrderDate)) prepared.Warnings.Add("No order date was provided. Today's date will be used.");
            return prepared;
        }
    }
}
