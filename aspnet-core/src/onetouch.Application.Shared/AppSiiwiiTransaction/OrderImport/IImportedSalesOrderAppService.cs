using System.Collections.Generic;
using System.Threading.Tasks;
using Abp.Application.Services;

namespace onetouch.AppSiiwiiTransaction.OrderImport
{
    public interface IImportedSalesOrderAppService : IApplicationService
    {
        Task<List<ImportedOrderVariant>> GetVariantsAsync(string code);
        Task<ImportedOrderApproval> ApproveAsync(ImportedSalesOrderInput order);
        Task<long> CreateAsync(ImportedOrderCreateInput input);
    }
}
