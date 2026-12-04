using System;
using System.Threading.Tasks;
using Abp.Application.Services;
using Abp.UI;
using onetouch.AppSiiwiiTransaction.OrderImport;
using onetouch.Configuration;

namespace onetouch.AppSiiwiiTransaction
{
    public class OrderDocumentImportAppService : ApplicationService, IOrderDocumentImportAppService
    {
        private const int MaxFileSizeBytes = 20 * 1024 * 1024;
        private readonly IAppConfigurationAccessor _configurationAccessor;
        private readonly IOrderDocumentExtractionProviderResolver _providerResolver;

        public OrderDocumentImportAppService(
            IAppConfigurationAccessor configurationAccessor,
            IOrderDocumentExtractionProviderResolver providerResolver)
        {
            _configurationAccessor = configurationAccessor;
            _providerResolver = providerResolver;
        }

        public async Task<OrderImportDraftDto> ExtractAsync(OrderImportFile file)
        {
            if (file == null || file.Content == null || file.Content.Length == 0)
            {
                throw new UserFriendlyException("Choose a PDF order document to import.");
            }

            if (file.Content.Length > MaxFileSizeBytes)
            {
                throw new UserFriendlyException("The order PDF must be 20 MB or smaller.");
            }

            if (!string.Equals(file.ContentType, "application/pdf", StringComparison.OrdinalIgnoreCase)
                && !string.Equals(System.IO.Path.GetExtension(file.FileName), ".pdf", StringComparison.OrdinalIgnoreCase))
            {
                throw new UserFriendlyException("Only PDF files are supported for the first order import version.");
            }

            var configuration = _configurationAccessor.Configuration;
            var providerKey = configuration["OrderImport:Provider"];
            if (string.IsNullOrWhiteSpace(providerKey))
            {
                providerKey = "OpenAI";
            }

            return await _providerResolver.ExtractAsync(providerKey, file);
        }
    }
}
