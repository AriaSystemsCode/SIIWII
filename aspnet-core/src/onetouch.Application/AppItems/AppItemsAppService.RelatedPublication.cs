using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using onetouch.AppEntities;

namespace onetouch.AppItems
{
    public partial class AppItemsAppService
    {
        private async Task<IList<AppEntitiesRelationship>> BuildPublishedRelatedRelationships(
            AppEntity source, string publishedParentCode)
        {
            // Product View treats both directions as related. Store each Marketplace link
            // from the product being published to the Marketplace copy of its counterpart.
            var relationships = (source.EntitiesRelationships ?? Array.Empty<AppEntitiesRelationship>())
                .Select(relation => (Relation: relation, Incoming: false, RelatedId: relation.RelatedEntityId))
                .Concat((source.RelatedEntitiesRelationships ?? Array.Empty<AppEntitiesRelationship>())
                    .Select(relation => (Relation: relation, Incoming: true, RelatedId: relation.EntityId)))
                .ToList();
            var relatedEntityIds = relationships.Select(link => link.RelatedId).Distinct().ToList();
            var result = new List<AppEntitiesRelationship>();
            if (relatedEntityIds.Count == 0)
                return result;

            var sourceItems = await _appItemRepository.GetAll().AsNoTracking()
                .Where(item => relatedEntityIds.Contains(item.EntityId))
                .Select(item => new { item.EntityId, item.SSIN, item.Code, item.TenantId, item.TenantOwner })
                .ToListAsync();
            var ssins = sourceItems.Where(item => !string.IsNullOrWhiteSpace(item.SSIN))
                .Select(item => item.SSIN).Distinct().ToList();
            var codes = sourceItems.Where(item => !string.IsNullOrWhiteSpace(item.Code))
                .Select(item => item.Code).Distinct().ToList();
            var publishedItems = await _appMarketplaceItem.GetAll().AsNoTracking()
                .Where(item => ssins.Contains(item.SSIN) || ssins.Contains(item.Code) || codes.Contains(item.ManufacturerCode))
                .Select(item => new { item.Id, item.SSIN, item.Code, item.ManufacturerCode, item.TenantOwner })
                .ToListAsync();

            var publishedBySourceEntity = new Dictionary<long, (long Id, string Code)>();
            foreach (var sourceItem in sourceItems)
            {
                var owner = sourceItem.TenantOwner > 0 ? sourceItem.TenantOwner : sourceItem.TenantId;
                var published = publishedItems
                    .Where(item => (!string.IsNullOrWhiteSpace(sourceItem.SSIN) &&
                        (string.Equals(item.SSIN, sourceItem.SSIN, StringComparison.OrdinalIgnoreCase) ||
                         string.Equals(item.Code, sourceItem.SSIN, StringComparison.OrdinalIgnoreCase))) ||
                        (item.TenantOwner == owner && string.Equals(item.ManufacturerCode, sourceItem.Code, StringComparison.OrdinalIgnoreCase)))
                    .OrderByDescending(item => string.Equals(item.SSIN, sourceItem.SSIN, StringComparison.OrdinalIgnoreCase))
                    .ThenByDescending(item => item.TenantOwner == owner)
                    .ThenBy(item => item.Id)
                    .FirstOrDefault();
                if (published != null)
                    publishedBySourceEntity[sourceItem.EntityId] = (published.Id, published.Code);
            }

            var addedPublishedIds = new HashSet<long>();
            foreach (var (relation, incoming, relatedId) in relationships)
            {
                if (!publishedBySourceEntity.TryGetValue(relatedId, out var published) || !addedPublishedIds.Add(published.Id))
                    continue;

                result.Add(new AppEntitiesRelationship
                {
                    EntityCode = publishedParentCode,
                    EntityTypeCode = incoming ? relation.RelatedEntityTypeCode : relation.EntityTypeCode,
                    EntityTable = incoming ? relation.RelatedEntityTable : relation.EntityTable,
                    TenantId = incoming ? relation.RelatedTenantId : relation.TenantId,
                    ContactId = incoming ? relation.RelatedContactId : relation.ContactId,
                    RelatedEntityId = published.Id,
                    RelatedEntityCode = published.Code,
                    RelatedEntityTypeCode = incoming ? relation.EntityTypeCode : relation.RelatedEntityTypeCode,
                    RelatedEntityTable = incoming ? relation.EntityTable : relation.RelatedEntityTable,
                    RelatedTenantId = incoming ? relation.TenantId : relation.RelatedTenantId,
                    RelatedContactId = incoming ? relation.ContactId : relation.RelatedContactId
                });
            }
            return result;
        }
    }
}
