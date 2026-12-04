using System.Threading;
using System.Threading.Tasks;

namespace onetouch.AppSiiwiiTransaction.OrderImport
{
    /// <summary>
    /// Provider boundary for turning an order document into an editable transaction draft.
    /// Implement this contract to add Parseur or a locally hosted model without changing the UI.
    /// </summary>
    public interface IOrderDocumentExtractionProvider
    {
        string ProviderKey { get; }

        Task<OrderImportDraftDto> ExtractAsync(OrderImportFile file, CancellationToken cancellationToken = default);
    }
}
