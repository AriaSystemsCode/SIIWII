using System.Threading.Tasks;
using Abp.Application.Services;

namespace onetouch.AppSiiwiiTransaction.OrderImport
{
    public interface IOrderDocumentImportAppService : IApplicationService
    {
        Task<OrderImportDraftDto> ExtractAsync(OrderImportFile file);
    }
}
