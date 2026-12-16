using System.Linq;
using onetouch.AppMarketplaceItems;
using onetouch.AppMarketplaceItems.Dtos;
using Xunit;
using Product = onetouch.AppMarketplaceItems.AppMarketplaceItems;

namespace onetouch.Tests.AppMarketplaceItems
{
    public class MarketplaceProductQueryTests
    {
        [Fact]
        public void Visible_products_do_not_require_an_msrp_or_an_exchange_rate()
        {
            var products = new[]
            {
                new Product { Id = 1, SharingLevel = 1, ItemPricesFkList = new[] { Msrp("USD") } },
                new Product { Id = 2, SharingLevel = 1, ItemPricesFkList = new[] { Msrp("MAD") } },
                new Product { Id = 3, SharingLevel = 1 },
                new Product { Id = 4, SharingLevel = 1, ParentId = 3 }
            };

            var visible = products.AsQueryable().VisibleInMarketplace(SharingLevels.Public, false, 7, 10);

            Assert.Equal(new long[] { 1, 2, 3 }, visible.Select(p => p.Id));
        }

        [Fact]
        public void Sharing_and_stock_filters_apply_to_owned_public_and_shared_items()
        {
            var products = new[]
            {
                new Product { Id = 1, SharingLevel = 1 },
                new Product { Id = 2, SharingLevel = 2, StockAvailability = 1,
                    ItemSharingFkList = new[] { new AppMarketplaceItemSharings { SharedUserId = 7 } } },
                new Product { Id = 3, SharingLevel = 2, StockAvailability = 1,
                    ItemSharingFkList = new[] { new AppMarketplaceItemSharings { SharedUserId = 9 } } },
                new Product { Id = 4, TenantOwner = 10 }
            }.AsQueryable();

            Assert.Equal(new long[] { 1, 4 }, products.VisibleInMarketplace(SharingLevels.Public, false, 7, 10).Select(p => p.Id));
            Assert.Equal(new long[] { 2, 4 }, products.VisibleInMarketplace(SharingLevels.SharedWithMe, false, 7, 10).Select(p => p.Id));
            Assert.Equal(new long[] { 2 }, products.VisibleInMarketplace(SharingLevels.PublicAndSharedWithMe, true, 7, 10).Select(p => p.Id));
        }

        private static AppMarketplaceItemPrices Msrp(string currency) =>
            new AppMarketplaceItemPrices { Code = "MSRP", CurrencyCode = currency, IsDefault = true, Price = 10 };
    }
}
