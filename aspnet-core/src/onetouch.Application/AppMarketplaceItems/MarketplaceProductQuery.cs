using System.Linq;
using onetouch.AppMarketplaceItems.Dtos;

namespace onetouch.AppMarketplaceItems
{
    internal static class MarketplaceProductQuery
    {
        internal static IQueryable<AppMarketplaceItems> VisibleInMarketplace(
            this IQueryable<AppMarketplaceItems> products, SharingLevels sharingLevel, bool onlyAvailableStock,
            long? userId, int? ownerTenantId, long? contactUserId = null)
        {
            var includePublic = sharingLevel == SharingLevels.Public || sharingLevel == SharingLevels.PublicAndSharedWithMe;
            var includeShared = sharingLevel == SharingLevels.SharedWithMe || sharingLevel == SharingLevels.PublicAndSharedWithMe;

            return products.Where(item => item.ParentId == null
                && (!onlyAvailableStock || item.StockAvailability > 0)
                && ((includePublic && item.SharingLevel == 1)
                    || (includeShared && item.SharingLevel == 2 && item.ItemSharingFkList.Any(s => s.SharedUserId == userId))
                    || (contactUserId != null && item.ItemSharingFkList.Any(s => s.SharedUserId == contactUserId))
                    || item.TenantOwner == ownerTenantId));
        }
    }
}
