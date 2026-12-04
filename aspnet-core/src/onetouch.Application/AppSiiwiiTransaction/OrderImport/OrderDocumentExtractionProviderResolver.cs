using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Abp.Dependency;
using Abp.UI;
using onetouch.AppSiiwiiTransaction.OrderImport;

namespace onetouch.AppSiiwiiTransaction
{
    public interface IOrderDocumentExtractionProviderResolver
    {
        Task<OrderImportDraftDto> ExtractAsync(string providerKey, OrderImportFile file, CancellationToken cancellationToken = default);
    }

    public class OrderDocumentExtractionProviderResolver : IOrderDocumentExtractionProviderResolver, ITransientDependency
    {
        private readonly IIocResolver _iocResolver;

        public OrderDocumentExtractionProviderResolver(IIocResolver iocResolver)
        {
            _iocResolver = iocResolver;
        }

        public async Task<OrderImportDraftDto> ExtractAsync(string providerKey, OrderImportFile file, CancellationToken cancellationToken = default)
        {
            var providers = _iocResolver.ResolveAll<IOrderDocumentExtractionProvider>();
            try
            {
                var provider = providers.FirstOrDefault(candidate =>
                    string.Equals(candidate.ProviderKey, providerKey, StringComparison.OrdinalIgnoreCase));

                if (provider == null)
                {
                    throw new UserFriendlyException($"Order import provider '{providerKey}' is not registered.");
                }

                return await provider.ExtractAsync(file, cancellationToken);
            }
            finally
            {
                foreach (var provider in providers)
                {
                    _iocResolver.Release(provider);
                }
            }
        }
    }
}
