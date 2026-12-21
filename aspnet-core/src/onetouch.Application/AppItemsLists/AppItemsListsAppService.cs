using System;
using System.Linq;
using System.Linq.Dynamic.Core;
using Abp.Linq.Extensions;
using System.Collections.Generic;
using System.Threading.Tasks;
using Abp.Domain.Repositories;
using onetouch.AppItemsLists.Exporting;
using onetouch.AppItemsLists.Dtos;
using onetouch.Dto;
using Abp.Application.Services.Dto;
using onetouch.Authorization;
using Abp.Extensions;
using Abp.Authorization;
using Microsoft.EntityFrameworkCore;
using Abp.UI;
using onetouch.Storage;
using onetouch.Helpers;
using onetouch.AppEntities.Dtos;
using onetouch.AppEntities;
using onetouch.AppItems;
using onetouch.AppItems.Dtos;
using Abp.Domain.Uow;
using onetouch.Authorization.Users.Profile;
using Newtonsoft.Json;
using onetouch.SystemObjects;
using onetouch.AppItemSelectors;
using onetouch.EntityFrameworkCore;
using Abp.EntityFrameworkCore.Uow;
using onetouch.SystemObjects.Dtos;
using onetouch.AppMarketplaceItemLists;
using onetouch.AppMarketplaceItems;
using Abp.AspNetZeroCore.Timing;
using onetouch.AppMarketplaceContacts;
using onetouch.AppSiiwiiTransaction.Dtos;
using onetouch.AppContacts;
using Microsoft.Extensions.Configuration;
using onetouch.Configuration;
using onetouch.Notifications;

namespace onetouch.AppItemsLists
{
    [AbpAuthorize(AppPermissions.Pages_AppItemsLists)]
    public class AppItemsListsAppService : onetouchAppServiceBase, IAppItemsListsAppService
    {
        //MMT33-2
        private readonly IRepository<AppMarketplaceItemLists.AppMarketplaceItemLists, long> _appMarketplaceItemListRepository;
        private readonly IRepository<AppMarketplaceItemsListDetails, long> _appMarketplaceItemsListDetailRepository;
        private readonly IRepository<AppMarketplaceItemSharings, long> _appMarketplaceItemSharing;
        private readonly IRepository<AppMarketplaceItems.AppMarketplaceItems, long> _appMarketplaceItem;
        //MMT33-2
        private readonly IRepository<AppItemsList, long> _appItemsListRepository;
        private readonly IRepository<AppItemsListDetail, long> _appItemsListDetailRepository;
        private readonly IRepository<AppItemSelector, long> _appItemSelectorRepository;
        private readonly ISycEntityObjectStatusesAppService _sycEntityObjectStatusesAppService;

        private readonly IAppItemsListsExcelExporter _appItemsListsExcelExporter;
        private readonly IAppEntitiesAppService _appEntitiesAppService;
        private readonly IRepository<AppItem, long> _appItemRepository;
        private readonly IRepository<AppEntity, long> _appEntityRepository;
        private readonly IRepository<AppEntitiesRelationship, long> _appEntitiesRelationshipRepository;
        private readonly IRepository<AppItemSharing, long> _appItemSharingRepository;

        private readonly Helper _helper;
        private readonly IProfileAppService _iProfileAppService;
        //I45
        private readonly IAppItemsAppService _appItemsAppService;
        private readonly ISycEntityObjectTypesAppService _sycEntityObjectTypesAppService;
        private readonly IRepository<SydObject, long> _sydObjectRepository;
        //I45
        //I49[Start]
        private readonly IRepository<AppMarketplaceContact, long> _appMarketplaceAccountsRepository;
        private readonly IRepository<AppContactRelationshipInfo,long> _appContactRelationshipInfoRepository;
        private readonly IConfigurationRoot _appConfiguration;
        //I49[End]
        private readonly IAppNotifier _appNotifier;
        public AppItemsListsAppService(IRepository<AppItemsList, long> appItemsListRepository, IAppItemsListsExcelExporter appItemsListsExcelExporter, Helper helper
            , IAppEntitiesAppService appEntitiesAppService
            , IRepository<AppItem, long> appItemRepository
            , IRepository<AppEntity, long> appEntityRepository
            , IRepository<AppItemsListDetail, long> appItemsListDetailRepository
            , IRepository<AppItemSharing, long> appItemSharingRepository
            , IRepository<AppEntitiesRelationship, long> appEntitiesRelationshipRepository
            , IProfileAppService iProfileAppService
            , ISycEntityObjectStatusesAppService sycEntityObjectStatusesAppService
            , IRepository<AppItemSelector, long> appItemSelectorRepository, IRepository<AppMarketplaceItemLists.AppMarketplaceItemLists, long> appMarketplaceItemListRepository,
             IRepository<AppMarketplaceItemsListDetails, long> appMarketplaceItemsListDetailRepository,
             IRepository<AppMarketplaceItemSharings, long> appMarketplaceItemSharing, 
             IRepository<AppMarketplaceItems.AppMarketplaceItems, long> appMarketplaceItem,
             IAppItemsAppService appItemsAppService,
             ISycEntityObjectTypesAppService sycEntityObjectTypesAppService, 
             IRepository<SydObject, long> sydObjectRepository, IRepository<AppMarketplaceContact, long> appMarketplaceAccountsRepository,
             IRepository<AppContactRelationshipInfo, long> appContactRelationshipInfoRepository,
             IAppConfigurationAccessor appConfigurationAccessor,
             IAppNotifier appNotifier)
        {
            _appNotifier = appNotifier;
            _appConfiguration = appConfigurationAccessor.Configuration;
            //I45
            _sydObjectRepository = sydObjectRepository;
            _appItemsAppService = appItemsAppService;
            _sycEntityObjectTypesAppService = sycEntityObjectTypesAppService;
            //I45
            //MMT33-2
            _appMarketplaceItem = appMarketplaceItem;
            _appMarketplaceItemListRepository = appMarketplaceItemListRepository;
            _appMarketplaceItemsListDetailRepository = appMarketplaceItemsListDetailRepository;
            _appMarketplaceItemSharing = appMarketplaceItemSharing;
            //MMT33-2
            _appItemsListRepository = appItemsListRepository;
            _appItemsListsExcelExporter = appItemsListsExcelExporter;
            _helper = helper;
            _appEntitiesAppService = appEntitiesAppService;
            _appEntityRepository = appEntityRepository;
            _appItemRepository = appItemRepository;
            _appItemsListDetailRepository = appItemsListDetailRepository;
            _appItemSharingRepository = appItemSharingRepository;
            _appEntitiesRelationshipRepository = appEntitiesRelationshipRepository;
            _iProfileAppService = iProfileAppService;
            _sycEntityObjectStatusesAppService = sycEntityObjectStatusesAppService;
            _appItemSelectorRepository = appItemSelectorRepository;
            _appMarketplaceAccountsRepository = appMarketplaceAccountsRepository;
            _appContactRelationshipInfoRepository = appContactRelationshipInfoRepository;
        }

        public async Task<PagedResultDto<GetAppItemsListForViewDto>> GetAll(GetAllAppItemsListsInput input)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {

                //var filteredAppItemsLists = _appItemsListRepository.GetAll()
                //    .Include(x => x.ItemSharingFkList)
                //        .Include(x => x.EntityFk).ThenInclude(x => x.EntitiesRelationships)
                //        //.Where(x=>x.EntityFk.EntitiesRelationships.Count()==0)
                //        .WhereIf(!string.IsNullOrWhiteSpace(input.Filter), e => false || e.Code.Contains(input.Filter) || e.Name.Contains(input.Filter))
                //        .WhereIf(input.FilterType == ItemsListFilterTypesEnum.MyItemsList, e => e.TenantId == AbpSession.TenantId && e.SharingLevel == 0)
                //        .WhereIf(input.FilterType == ItemsListFilterTypesEnum.Public, e => e.TenantId != AbpSession.TenantId && e.SharingLevel == 1)
                //        .WhereIf(input.FilterType == ItemsListFilterTypesEnum.SharedWithMe, e => e.TenantId != AbpSession.TenantId && e.SharingLevel == 2
                //                    && _appItemSharingRepository.GetAll().Count(c => c.ItemListId ==e.EntityFk.EntitiesRelationships.FirstOrDefault().RelatedEntityId && (c.SharedTenantId == AbpSession.TenantId || c.SharedUserId == AbpSession.UserId)) > 0);//.PageBy(input);


                var filteredAppItemsLists = (from il in _appItemsListRepository.GetAll()
                                             join etyr1 in _appEntityRepository.GetAll() on il.EntityId equals etyr1.Id into r10
                                             from etyrr1 in r10.DefaultIfEmpty()
                                             join er1 in _appEntitiesRelationshipRepository.GetAll() on il.EntityId equals er1.EntityId into r1
                                             from rr1 in r1.DefaultIfEmpty()
                                                 //join ilp in _appItemsListRepository.GetAll().Include(x=>x.ItemSharingFkList) on er.EntityId equals ilp.EntityId
                                             join er2 in _appEntitiesRelationshipRepository.GetAll() on il.EntityId equals er2.RelatedEntityId into r2
                                             from rr2 in r2.DefaultIfEmpty()
                                             join ilp in _appItemsListRepository.GetAll().Include(x => x.ItemSharingFkList) on rr2.EntityId equals ilp.EntityId into i
                                             from ilpp in i.DefaultIfEmpty()
                                             where (
                                             (string.IsNullOrWhiteSpace(input.Filter) || il.Code.Contains(input.Filter) || il.Name.Contains(input.Filter))
                                             && (
                                                (input.FilterType == ItemsListFilterTypesEnum.MyItemsList && il.TenantId == AbpSession.TenantId && il.SharingLevel == 0)
                                                || (input.FilterType == ItemsListFilterTypesEnum.Public && il.SharingLevel == 1)
                                                || (input.FilterType == ItemsListFilterTypesEnum.SharedWithMe && il.TenantId != AbpSession.TenantId && il.SharingLevel == 2
                                                      && ilpp.ItemSharingFkList.Count(c => c.SharedUserId == AbpSession.UserId) > 0)
                                            ))
                                             select new
                                             {
                                                 //T-SII-20230618.0001,1 MMT 06/20/2023 Enhance Product browse page[Start]
                                                 il.SSIN,
                                                 //T-SII-20230618.0001,1 MMT 06/20/2023 Enhance Product browse page[End]
                                                 il.Code,
                                                 il.Name,
                                                 il.SharingLevel,
                                                 Id = il.Id,
                                                 EntityId = il.EntityId,
                                                 Description = il.Description,
                                                 CreationTime = il.CreationTime,
                                                 Published = rr1 != null,
                                                 CreatorUserId = il.CreatorUserId,
                                                 ItemsCount = il.AppItemsListDetails.Count(x => x.ItemFK.ParentId == null),
                                                 TenantId = il.TenantId,
                                                 StatusCode = etyrr1.EntityObjectStatusCode,
                                                 StatusId = etyrr1.EntityObjectStatusId
                                             }); ;

                //MMT45
                if (input.FilterType != ItemsListFilterTypesEnum.MyItemsList)
                {
                    filteredAppItemsLists = from il in _appMarketplaceItemListRepository.GetAll()
                                            .WhereIf(input.FilterType == ItemsListFilterTypesEnum.Public, z => z.SharingLevel == 1)
                                            .WhereIf(input.FilterType == ItemsListFilterTypesEnum.SharedWithMe, z => z.SharingLevel == 2 && z.TenantId != AbpSession.TenantId &&
                                             z.ItemSharingFkList.Count(c => c.SharedUserId == AbpSession.UserId) > 0)
                                            select new
                                            {
                                                il.SSIN,
                                                il.Code,
                                                il.Name,
                                                il.SharingLevel,
                                                Id = il.Id,
                                                EntityId = il.Id,
                                                Description = il.Description,
                                                CreationTime = il.CreationTime,
                                                Published = true,
                                                CreatorUserId = il.CreatorUserId,
                                                ItemsCount = il.AppItemsListDetails.Count(x => x.ItemFK.ParentId == null),
                                                TenantId = il.TenantId,
                                                StatusCode = il.EntityObjectStatusCode,
                                                StatusId = il.EntityObjectStatusId
                                            };
                }
                //MMT45
                var totalCount = await filteredAppItemsLists.CountAsync();
                if (input.NoLimit == true) input.MaxResultCount = totalCount;
                //T-SII-20230618.0001,1 MMT 06/20/2023 Enhance Product browse page[Start]
                //var pagedAndFilteredAppItemsLists = filteredAppItemsLists
                //    .OrderBy(input.Sorting ?? "id asc")
                //    .PageBy(input);
                var pagedAndFilteredAppItemsLists = filteredAppItemsLists
                    .OrderBy(input.Sorting ?? "id asc");
                //T-SII-20230618.0001,1 MMT 06/20/2023 Enhance Product browse page[Start]
                //var imageQuery = _appItemsListRepository.GetAll().Include(x=>x.AppItemsListDetails).ThenInclude(x => x.ItemFK).ThenInclude(x => x.EntityFk).ThenInclude(x => x.EntityAttachments).ThenInclude(x => x.AttachmentFk);

                var appItemsLists = from o in pagedAndFilteredAppItemsLists
                                        //T-SII-20230618.0001,1 MMT 06/20/2023 Enhance Product browse page[Start]
                                    join m in _appMarketplaceItemListRepository.GetAll().Where(a => a.TenantOwner == AbpSession.TenantId)
                                    on o.SSIN equals m.Code into j1
                                    from j2 in j1.DefaultIfEmpty()
                                        //T-SII-20230618.0001,1 MMT 06/20/2023 Enhance Product browse page[End]
                                    select new GetAppItemsListForViewDto()
                                    {
                                        AppItemsList = new AppItemsListDto
                                        {

                                            SSIN = o.SSIN,
                                            Code = o.Code,
                                            Name = o.Name,
                                            //T-SII-20230618.0001,1 MMT 06/20/2023 Enhance Product browse page[Start]
                                            //SharingLevel = o.SharingLevel,
                                            SharingLevel = ((input.FilterType != ItemsListFilterTypesEnum.MyItemsList)? o.SharingLevel: (j2 != null ? j2.SharingLevel : null)),
                                            //T-SII-20230618.0001,1 MMT 06/20/2023 Enhance Product browse page[End]
                                            Id = o.Id,
                                            Description = o.Description,
                                            Published = o.Published || j2 != null,
                                            CreationTime = o.CreationTime,
                                            CreatorUserName = UserManager.Users.FirstOrDefault(x => x.Id == o.CreatorUserId).FullName,
                                            ItemsCount = o.ItemsCount,
                                            TenantId = o.TenantId,
                                            StatusCode = o.StatusCode,
                                            StatusId = o.StatusId
                                            //ImgURL = (imageQuery.FirstOrDefault(x => x.Id == o.Id).AppItemsListDetails!=null
                                            //                && imageQuery.FirstOrDefault(x => x.Id == o.Id).AppItemsListDetails.FirstOrDefault().ItemFK.EntityFk.EntityAttachments!=null)
                                            //     ?
                                            //      "attachments/" + AbpSession.TenantId + "/" + imageQuery.FirstOrDefault(x => x.Id == o.Id).AppItemsListDetails.FirstOrDefault().ItemFK.EntityFk.EntityAttachments.FirstOrDefault().AttachmentFk.Attachment
                                            //      : "",
                                        }
                                    };

                //T-SII-20230618.0001,1 MMT 06/20/2023 Enhance Product browse page[Start]
                var appItemsPage = appItemsLists.PageBy(input);
                //T-SII-20230618.0001,1 MMT 06/20/2023 Enhance Product browse page[End]


                //T-SII-20230618.0001,1 MMT 06/20/2023 Enhance Product browse page[Start]
                //var appItemsListsWithImages = await appItemsLists.ToListAsync();
                var appItemsListsWithImages = await appItemsPage.ToListAsync();
                //T-SII-20230618.0001,1 MMT 06/20/2023 Enhance Product browse page[End]
                var listSSINs = appItemsListsWithImages.Select(x => x.AppItemsList.SSIN)
                    .Where(x => !string.IsNullOrEmpty(x)).Distinct().ToList();
                var usedSSINs = await _appItemsListRepository.GetAll()
                    .Where(x => listSSINs.Contains(x.SSIN) && x.TenantId != AbpSession.TenantId)
                    .Select(x => x.SSIN).Distinct().ToListAsync();
                var foreignOwned = await _appMarketplaceItemListRepository.GetAll()
                    .Where(x => usedSSINs.Contains(x.SSIN) && x.TenantOwner != AbpSession.TenantId)
                    .Select(x => x.SSIN).ToListAsync();
                var usedSet = new HashSet<string>(usedSSINs.Except(foreignOwned));
                foreach (var list in appItemsListsWithImages)
                    list.AppItemsList.UsedByOtherCustomers = list.AppItemsList.SSIN != null && usedSet.Contains(list.AppItemsList.SSIN);
                var listIds = appItemsListsWithImages.Select(x => x.AppItemsList.Id).ToList();
                if (input.FilterType == ItemsListFilterTypesEnum.MyItemsList)
                {
                    var images = await _appItemsListDetailRepository.GetAll()
                        .Where(x => listIds.Contains(x.ItemsListId))
                        .OrderBy(x => x.Id)
                        .SelectMany(x => x.ItemFK.EntityFk.EntityAttachments
                            .Where(a => a.IsDefault)
                            .Select(a => new { ListId = x.ItemsListId, a.AttachmentFk.Attachment }))
                        .ToListAsync();
                    var imagesByList = images.GroupBy(x => x.ListId)
                        .ToDictionary(x => x.Key, x => x.First().Attachment);
                    foreach (var item in appItemsListsWithImages)
                    {
                        item.AppItemsList.ImgURL = imagesByList.TryGetValue(item.AppItemsList.Id, out var image)
                            ? "attachments/" + item.AppItemsList.TenantId + "/" + image
                            : "";
                    }
                }
                else
                {
                    var images = await _appMarketplaceItemsListDetailRepository.GetAll()
                        .Where(x => listIds.Contains(x.AppMarketplaceItemsListId))
                        .OrderBy(x => x.Id)
                        .SelectMany(x => x.ItemFK.EntityAttachments
                            .Where(a => a.IsDefault)
                            .Select(a => new { ListId = x.AppMarketplaceItemsListId, a.AttachmentFk.Attachment }))
                        .ToListAsync();
                    var imagesByList = images.GroupBy(x => x.ListId)
                        .ToDictionary(x => x.Key, x => x.First().Attachment);
                    foreach (var item in appItemsListsWithImages)
                    {
                        item.AppItemsList.ImgURL = imagesByList.TryGetValue(item.AppItemsList.Id, out var image)
                            ? "attachments/-1/" + image
                            : "";
                    }
                }

                return new PagedResultDto<GetAppItemsListForViewDto>(
                    totalCount,
                    appItemsListsWithImages
                );
            }
        }

        public async Task<List<AppItemsListItemVariationDto>> GetItemsListVariations(long ItemId, long ItemsListId)
        {
            var selectedVariations = await _appItemsListDetailRepository.GetAll()
                            .Include(x => x.ItemFK).ThenInclude(x => x.EntityFk).ThenInclude(x => x.EntityAttachments)
                            .Include(x => x.ItemFK).ThenInclude(x => x.ParentFkList).ThenInclude(x => x.EntityFk).ThenInclude(x => x.EntityExtraData).ThenInclude(x => x.AttributeValueFk)
                            .Include(x => x.ItemFK).ThenInclude(x => x.ParentFkList).ThenInclude(x => x.EntityFk).ThenInclude(x => x.EntityExtraData).ThenInclude(x => x.EntityObjectTypeFk)
                            .Where(x => x.ItemsListId == ItemsListId && x.ItemFK.ParentId == ItemId).ToListAsync();
            var appItemsListItemVariations = new List<AppItemsListItemVariationDto>();
            foreach (var itemVariation in selectedVariations)
            {
                var listItemVariationDto = ObjectMapper.Map<AppItemsListItemVariationDto>(itemVariation);

                listItemVariationDto.Variation = ObjectMapper.Map<AppItemVariationDto>(itemVariation.ItemFK);
                appItemsListItemVariations.Add(listItemVariationDto);
            }
            return appItemsListItemVariations;

        }

        public async Task<long> GetItemsListDetailId(long ItemId, long ItemsListId)
        {
            var items = await _appItemsListDetailRepository.GetAll()
                        .FirstOrDefaultAsync(x => x.ItemId == ItemId && x.ItemsListId == ItemsListId);

            return items == null ? 0 : items.Id;

        }

        public async Task<PagedResultDto<CreateOrEditAppItemsListItemDto>> GetDetails(GetDetailsInput input)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                var filteredAppItemsListItems = _appItemsListDetailRepository.GetAll()
                            .AsNoTracking()
                            .WhereIf(input.ItemId > 0, x => x.ItemId == input.ItemId)
                            .Where(x => x.ItemsListId == input.ItemListId && x.ItemFK.ParentId == null)
                            ;

                var pagedAndFilteredAppItemsListItems = filteredAppItemsListItems
                    .Include(x => x.ItemFK).ThenInclude(x => x.EntityFk).ThenInclude(x => x.EntityAttachments).ThenInclude(x => x.AttachmentFk)
                    .OrderBy(input.Sorting ?? "id asc")
                    .PageBy(input);

                var pagedItems = await pagedAndFilteredAppItemsListItems.ToListAsync();
                var appItemsLists = ObjectMapper.Map<IReadOnlyList<CreateOrEditAppItemsListItemDto>>(pagedItems);

                var parentItemIds = pagedItems.Select(x => x.ItemId).ToList();
                var variations = parentItemIds.Count == 0
                    ? new List<AppItemsListDetail>()
                    : await _appItemsListDetailRepository.GetAll()
                        .AsNoTracking()
                        .Include(x => x.ItemFK).ThenInclude(x => x.ParentFk)
                        .Include(x => x.ItemFK).ThenInclude(x => x.EntityFk).ThenInclude(x => x.EntityAttachments).ThenInclude(x => x.AttachmentFk)
                        .Include(x => x.ItemFK).ThenInclude(x => x.EntityFk).ThenInclude(x => x.EntityExtraData).ThenInclude(x => x.AttributeValueFk)
                        .Include(x => x.ItemFK).ThenInclude(x => x.EntityFk).ThenInclude(x => x.EntityExtraData).ThenInclude(x => x.EntityObjectTypeFk)
                        .Where(x => x.ItemsListId == input.ItemListId &&
                                    x.ItemFK.ParentId.HasValue &&
                                    parentItemIds.Contains(x.ItemFK.ParentId.Value))
                        .ToListAsync();

                var variationsByParentId = variations
                    .GroupBy(x => x.ItemFK.ParentId.Value)
                    .ToDictionary(
                        group => group.Key,
                        group => group.Select(itemVariation =>
                        {
                            var variationDto = ObjectMapper.Map<AppItemsListItemVariationDto>(itemVariation);
                            variationDto.StatusCode = itemVariation.ItemFK.EntityFk.EntityObjectStatusCode;
                            variationDto.Variation = ObjectMapper.Map<AppItemVariationDto>(itemVariation.ItemFK);
                            return variationDto;
                        }).ToList());

                var pagedItemsById = pagedItems.ToDictionary(x => x.Id);
                foreach (var item in appItemsLists)
                {
                    item.StatusCode = pagedItemsById[item.Id].ItemFK.EntityFk.EntityObjectStatusCode;
                    item.AppItemsListItemVariations = variationsByParentId.TryGetValue(item.ItemId, out var itemVariations)
                        ? itemVariations
                        : new List<AppItemsListItemVariationDto>();

                    var attachment = pagedItemsById[item.Id].ItemFK.EntityFk.EntityAttachments.FirstOrDefault(z=>z.IsDefault==true)?.AttachmentFk;
                    item.ImageURL = attachment == null
                        ? ""
                        : "attachments/" + item.ImageURL + "/" + attachment.Attachment;
                }

                var totalCount = await filteredAppItemsListItems.CountAsync();

                return new PagedResultDto<CreateOrEditAppItemsListItemDto>(
                    totalCount,
                    appItemsLists
                );
            }
        }

        public async Task<List<CreateOrEditAppItemsListItemDto>> GetSelectedVariations(long ItemListId, long ItemId)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {

                var filteredAppItemsListItems = await _appItemsListDetailRepository.GetAll()
                            .Include(x => x.ItemFK).ThenInclude(x => x.EntityFk).ThenInclude(x => x.EntityAttachments)
                            .Include(x => x.ItemFK).ThenInclude(x => x.ParentFkList).ThenInclude(x => x.EntityFk).ThenInclude(x => x.EntityExtraData).ThenInclude(x => x.AttributeValueFk)
                            .Include(x => x.ItemFK).ThenInclude(x => x.ParentFkList).ThenInclude(x => x.EntityFk).ThenInclude(x => x.EntityExtraData).ThenInclude(x => x.EntityObjectTypeFk)
                            .Where(x => x.ItemsListId == ItemListId && x.ItemFK.ParentId == ItemId).ToListAsync()
                            ;

                var appItemsLists = ObjectMapper.Map<IReadOnlyList<CreateOrEditAppItemsListItemDto>>(filteredAppItemsListItems);

                var imageQuery = _appItemsListDetailRepository.GetAll().Include(x => x.ItemFK).ThenInclude(x => x.EntityFk).ThenInclude(x => x.EntityAttachments).ThenInclude(x => x.AttachmentFk);
                foreach (var item in appItemsLists)
                {
                    //item.VariationsCount = await _appItemRepository.CountAsync(x => x.ParentId == item.Id);
                    item.ImageURL = imageQuery.FirstOrDefault(x => x.Id == item.Id && x.ItemFK.EntityFk.EntityAttachments.Count > 0) != null
                                                ? "attachments/" + item.ImageURL + "/" + imageQuery.FirstOrDefault(x => x.Id == item.Id && x.ItemFK.EntityFk.EntityAttachments.Count > 0).ItemFK.EntityFk.EntityAttachments.FirstOrDefault(z => z.IsDefault == true).AttachmentFk.Attachment
                                                 : "";
                }

                return appItemsLists.ToList();
            }
        }


        public async Task<GetAppItemsListForEditOutput> GetAppItemsListForView(long id, bool isMarketplaceList = false)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                if (isMarketplaceList)
                {
                    var tenantId = AbpSession.TenantId;
                    var userId = AbpSession.UserId;
                    var marketplaceList = await _appMarketplaceItemListRepository.GetAll()
                        .AsNoTracking()
                        .Where(x => x.Id == id &&
                            (x.TenantOwner == tenantId || x.SharingLevel == 1 ||
                             x.ItemSharingFkList.Any(s => s.SharedTenantId == tenantId || s.SharedUserId == userId)))
                        .FirstOrDefaultAsync();

                    if (marketplaceList == null)
                        throw new UserFriendlyException("The shared product list could not be found or is not available to this user.");

                    var localItemsList = await _appItemsListRepository.GetAll()
                        .Where(x => x.TenantId == tenantId && x.SSIN == marketplaceList.SSIN && x.SharingLevel == 0)
                        .FirstOrDefaultAsync();
                    var marketplaceItemSSINs = await _appMarketplaceItemsListDetailRepository.GetAll()
                        .Where(x => x.AppMarketplaceItemsListId == id && x.ItemFK.ParentId == null)
                        .Select(x => x.AppMarketplaceItemSSIN)
                        .Distinct()
                        .ToListAsync();
                    var localItemSSINs = localItemsList == null
                        ? new HashSet<string>()
                        : new HashSet<string>(await _appItemsListDetailRepository.GetAll()
                            .Where(x => x.ItemsListId == localItemsList.Id && x.ItemFK.ParentId == null)
                            .Select(x => x.ItemSSIN)
                            .ToListAsync());

                    if (localItemsList == null || marketplaceItemSSINs.Any(ssin => !localItemSSINs.Contains(ssin)))
                    {
                        await CopyItemsFromItemList(id);
                        localItemsList = await _appItemsListRepository.GetAll()
                            .Where(x => x.TenantId == tenantId && x.SSIN == marketplaceList.SSIN && x.SharingLevel == 0)
                            .FirstOrDefaultAsync();
                    }

                    if (localItemsList == null)
                        throw new UserFriendlyException("The shared product list could not be prepared for printing.");

                    id = localItemsList.Id;
                }

                var appItemsList = await _appItemsListRepository.GetAll()
                    .AsNoTracking()
                    .Where(x => x.Id == id && x.TenantId == AbpSession.TenantId)
                    .Include(x => x.EntityFk)
                    .Include(x => x.ItemSharingFkList).ThenInclude(x => x.UserFk)
                    .FirstOrDefaultAsync();

                if (appItemsList == null)
                    throw new UserFriendlyException("The product list could not be found for this tenant.");

                var output = new GetAppItemsListForEditOutput { AppItemsList = ObjectMapper.Map<CreateOrEditAppItemsListDto>(appItemsList), TenantId = appItemsList.TenantId };
                output.AppItemsList.UsedByOtherCustomers = await IsUsedByOtherCustomers(appItemsList.SSIN);
                output.AppItemsList.AppItemsListItems = await GetDetails(new GetDetailsInput { ItemListId = id, SkipCount = 0, MaxResultCount = 10 });

                //get published flag
                var marketplaceItemList = await FindPublishedList(appItemsList);
                output.AppItemsList.Published = marketplaceItemList != null;

                //get entity state
                var jsonstring = await _appEntitiesAppService.GetAppEntityState(appItemsList.EntityId);
                if (!string.IsNullOrEmpty(jsonstring))
                {
                    var jsonObject = JsonConvert.DeserializeObject<AppItemsList>(jsonstring);
                    output.AppItemsList.Name = jsonObject.Name;
                    output.AppItemsList.Code = jsonObject.Code;
                    output.AppItemsList.Description = jsonObject.Description;
                }
                //MMT33-2
                output.ShowSync = false;
                if (marketplaceItemList != null)
                {
                    output.AppItemsList.UsersCount = marketplaceItemList.ItemSharingFkList.Count;
                    if (appItemsList.EntityFk?.EntityObjectStatusCode != StatusEnum.DRAFT.ToString() &&
                        await ListContentDiffers(appItemsList, marketplaceItemList))
                        output.ShowSync = true;

                    output.AppItemsList.SharingLevel = marketplaceItemList.SharingLevel;
                }
                else
                {
                    output.ShowSync = false;
                    output.AppItemsList.SharingLevel = 0;
                    output.AppItemsList.UsersCount = 0;
                }
                if (output.AppItemsList.SharingLevel == 0)
                {
                    output.NumberOfSubscribers = 0;
                }
                else
                {
                    var subscribersCnt = await _appEntityRepository.CountAsync(a => a.Code == appItemsList.SSIN & a.TenantId != null & a.TenantId != a.TenantOwner);
                    output.NumberOfSubscribers = subscribersCnt;
                }
                if (!string.IsNullOrEmpty(appItemsList.LastModificationTime.ToString()))
                    output.LastModifiedDate = DateTime.Parse(appItemsList.LastModificationTime.ToString());
                //MMT33-2
                return output;
            }
        }
        public async Task<List<AppItemsListItemVariationDto>> GetMarketplaceItemsListVariations(long ItemId, long ItemsListId)
        {
            var selectedVariations = await _appMarketplaceItemsListDetailRepository.GetAll()
                            .Include(x => x.ItemFK).ThenInclude(x => x.EntityAttachments)
                            .Include(x => x.ItemFK).ThenInclude(x => x.ParentFkList).ThenInclude(x => x.EntityExtraData).ThenInclude(x => x.AttributeValueFk)
                            .Include(x => x.ItemFK).ThenInclude(x => x.ParentFkList).ThenInclude(x => x.EntityExtraData).ThenInclude(x => x.EntityObjectTypeFk)
                            .Where(x => x.AppMarketplaceItemsListId == ItemsListId && x.ItemFK.ParentId == ItemId).ToListAsync();
            var appItemsListItemVariations = new List<AppItemsListItemVariationDto>();
            foreach (var itemVariation in selectedVariations)
            {
                var listItemVariationDto = ObjectMapper.Map<AppItemsListItemVariationDto>(itemVariation);

                listItemVariationDto.Variation = ObjectMapper.Map<AppItemVariationDto>(itemVariation.ItemFK);
                appItemsListItemVariations.Add(listItemVariationDto);
            }
            return appItemsListItemVariations;

        }
        //MMT45
        public async Task<PagedResultDto<CreateOrEditAppItemsListItemDto>> GetMarketplaceItemListDetails(GetDetailsInput input)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                var filteredAppItemsListItems = _appMarketplaceItemsListDetailRepository.GetAll()
                            .AsNoTracking()
                            .Include(x => x.ItemFK).ThenInclude(x => x.EntityAttachments).ThenInclude(z=>z.AttachmentFk)
                            .WhereIf(input.ItemId > 0, x => x.AppMarketplaceItemId == input.ItemId)
                            .Where(x => x.AppMarketplaceItemsListId == input.ItemListId && x.ItemFK.ParentId == null)
                            ;

                var pagedItems = await filteredAppItemsListItems
                    .OrderBy(input.Sorting ?? "id asc")
                    .PageBy(input)
                    .ToListAsync();

                var appItemsLists = ObjectMapper.Map<IReadOnlyList<CreateOrEditAppItemsListItemDto>>(pagedItems);
                var parentItemIds = pagedItems.Select(x => x.AppMarketplaceItemId).ToList();
                var variations = parentItemIds.Count == 0
                    ? new List<AppMarketplaceItemsListDetails>()
                    : await _appMarketplaceItemsListDetailRepository.GetAll()
                        .AsNoTracking()
                        .Include(x => x.ItemFK).ThenInclude(x => x.EntityAttachments).ThenInclude(x => x.AttachmentFk)
                        .Include(x => x.ItemFK).ThenInclude(x => x.EntityExtraData).ThenInclude(x => x.AttributeValueFk)
                        .Include(x => x.ItemFK).ThenInclude(x => x.EntityExtraData).ThenInclude(x => x.EntityObjectTypeFk)
                        .Where(x => x.AppMarketplaceItemsListId == input.ItemListId &&
                                    x.ItemFK.ParentId.HasValue &&
                                    parentItemIds.Contains(x.ItemFK.ParentId.Value))
                        .ToListAsync();

                var variationsByParentId = variations
                    .GroupBy(x => x.ItemFK.ParentId.Value)
                    .ToDictionary(
                        group => group.Key,
                        group => group.Select(itemVariation =>
                        {
                            var variationDto = ObjectMapper.Map<AppItemsListItemVariationDto>(itemVariation);
                            variationDto.StatusCode = itemVariation.ItemFK.EntityObjectStatusCode;
                            variationDto.Variation = ObjectMapper.Map<AppItemVariationDto>(itemVariation.ItemFK);
                            return variationDto;
                        }).ToList());

                foreach (var item in appItemsLists)
                {
                    item.AppItemsListItemVariations = variationsByParentId.TryGetValue(item.ItemId, out var itemVariations)
                        ? itemVariations
                        : new List<AppItemsListItemVariationDto>();

                    var parentItem = pagedItems.First(x => x.Id == item.Id).ItemFK;
                    item.StatusCode = parentItem.EntityObjectStatusCode;
                    var attachment = parentItem.EntityAttachments.FirstOrDefault(x => x.IsDefault == true)?.AttachmentFk;
                    item.ImageURL = attachment == null ? "" : "attachments/-1/" + attachment.Attachment;
                }

                var totalCount = await filteredAppItemsListItems.CountAsync();

                return new PagedResultDto<CreateOrEditAppItemsListItemDto>(
                    totalCount,
                    appItemsLists
                );
            }
        }
        private async Task<GetAppItemsListForEditOutput> GetAppItemsListFromMarketplace(EntityDto<long> input)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                //var appItemsList = await _appItemsListRepository.GetAll().Where(x => x.Id == input.Id && x.TenantId==AbpSession.TenantId).Include(x => x.ItemSharingFkList).ThenInclude(x => x.UserFk).FirstOrDefaultAsync();
                var appItemsList = await _appMarketplaceItemListRepository.GetAll().Where(x => x.Id == input.Id).Include(x => x.ItemSharingFkList).ThenInclude(x => x.UserFk).FirstOrDefaultAsync();

                var output = new GetAppItemsListForEditOutput { AppItemsList = ObjectMapper.Map<CreateOrEditAppItemsListDto>(appItemsList), TenantId = appItemsList.TenantId };
                output.AppItemsList.AppItemsListItems = await GetMarketplaceItemListDetails(new GetDetailsInput { ItemListId = input.Id, SkipCount = 0, MaxResultCount = 10 });

                //get published flag
                //var relation = await _appEntitiesRelationshipRepository.FirstOrDefaultAsync(x => x.EntityId == appItemsList.Id);
                output.AppItemsList.Published = true; //relation != null;
                if (output.AppItemsList.Users != null)
                {
                    foreach (var item in output.AppItemsList.Users)
                    {
                        var systemUser = UserManager.Users.FirstOrDefault(x => x.Id == item.Id);
                        if (systemUser != null && systemUser.Id > 0)
                        {
                            var profilePictureId = systemUser.ProfilePictureId;
                            if (profilePictureId != null)
                            {
                                item.ImageURL = "data:image/jpeg;base64," + _iProfileAppService.GetProfilePictureById((Guid)profilePictureId)?.Result?.ProfilePicture;
                            }
                        }
                    }
                }
                //get entity state
                var jsonstring = _appEntitiesAppService.GetAppEntityState(appItemsList.Id).Result;
                if (!string.IsNullOrEmpty(jsonstring))
                {
                    var jsonObject = JsonConvert.DeserializeObject<AppItemsList>(jsonstring);
                    output.AppItemsList.Name = jsonObject.Name;
                    output.AppItemsList.Code = jsonObject.Code;
                    output.AppItemsList.Description = jsonObject.Description;
                }
                //MMT33-2
                output.ShowSync = false;
                if (appItemsList.SSIN != null)
                {
                    var marketplaceItemList = await _appMarketplaceItemListRepository.GetAll().Where(a => a.Code == appItemsList.SSIN).FirstOrDefaultAsync();
                    if (marketplaceItemList != null)
                    {
                        if (marketplaceItemList.TimeStamp < appItemsList.TimeStamp)
                            output.ShowSync = true;

                        output.AppItemsList.SharingLevel = marketplaceItemList.SharingLevel;
                    }
                    else
                    {
                        output.ShowSync = false;
                        output.AppItemsList.SharingLevel = 0;
                    }
                    if (output.AppItemsList.SharingLevel == 0)
                    {
                        output.NumberOfSubscribers = 0;
                    }
                    else
                    {
                        var subscribersCnt = await _appEntityRepository.CountAsync(a => a.Code == appItemsList.SSIN & a.TenantId != null & a.TenantId != a.TenantOwner);
                        output.NumberOfSubscribers = subscribersCnt;
                    }
                }
                if (!string.IsNullOrEmpty(appItemsList.LastModificationTime.ToString()))
                    output.LastModifiedDate = DateTime.Parse(appItemsList.LastModificationTime.ToString());
                //MMT33-2
                return output;
            }

        }
        //MMT45
        [AbpAuthorize(AppPermissions.Pages_AppItemsLists_Edit)]
        public async Task<GetAppItemsListForEditOutput> GetAppItemsListForEdit(EntityDto<long> input)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                //var appItemsList = await _appItemsListRepository.GetAll().Where(x => x.Id == input.Id && x.TenantId==AbpSession.TenantId).Include(x => x.ItemSharingFkList).ThenInclude(x => x.UserFk).FirstOrDefaultAsync();
                var appItemsList = await _appItemsListRepository.GetAll().Where(x => x.Id == input.Id).Include(e => e.EntityFk).Include(x => x.ItemSharingFkList).ThenInclude(x => x.UserFk).FirstOrDefaultAsync();
                //MMT45
                if (appItemsList == null)
                {
                    return await GetAppItemsListFromMarketplace(input);
                }
                //MMT45
                var output = new GetAppItemsListForEditOutput { AppItemsList = ObjectMapper.Map<CreateOrEditAppItemsListDto>(appItemsList), TenantId = appItemsList.TenantId };
                output.AppItemsList.UsedByOtherCustomers = await IsUsedByOtherCustomers(appItemsList.SSIN);
                output.AppItemsList.AppItemsListItems = await GetDetails(new GetDetailsInput { ItemListId = input.Id, SkipCount = 0, MaxResultCount = 10 });

                //get published flag
                var marketplaceItemList = await FindPublishedList(appItemsList);
                output.AppItemsList.Published = marketplaceItemList != null;
                foreach (var item in output.AppItemsList.Users)
                {
                    var systemUser = UserManager.Users.FirstOrDefault(x => x.Id == item.Id);
                    if (systemUser != null && systemUser.Id > 0)
                    {
                        var profilePictureId = systemUser.ProfilePictureId;
                        if (profilePictureId != null)
                        {
                            item.ImageURL = "data:image/jpeg;base64," + _iProfileAppService.GetProfilePictureById((Guid)profilePictureId)?.Result?.ProfilePicture;
                        }
                    }
                }
                //get entity state
                var jsonstring = _appEntitiesAppService.GetAppEntityState(appItemsList.EntityId).Result;
                if (!string.IsNullOrEmpty(jsonstring))
                {
                    var jsonObject = JsonConvert.DeserializeObject<AppItemsList>(jsonstring);
                    output.AppItemsList.Name = jsonObject.Name;
                    output.AppItemsList.Code = jsonObject.Code;
                    output.AppItemsList.Description = jsonObject.Description;
                }
                //MMT33-2
                output.ShowSync = false;
                if (marketplaceItemList != null)
                {
                    output.AppItemsList.UsersCount = marketplaceItemList.ItemSharingFkList.Count;
                    if (appItemsList.EntityFk?.EntityObjectStatusCode != StatusEnum.DRAFT.ToString() &&
                        await ListContentDiffers(appItemsList, marketplaceItemList))
                        output.ShowSync = true;

                    output.AppItemsList.SharingLevel = marketplaceItemList.SharingLevel;
                    if (output.AppItemsList.SharingLevel == 0)
                    {
                        output.NumberOfSubscribers = 0;
                    }
                    else
                    {
                        var subscribersCnt = await _appEntityRepository.CountAsync(a => a.Code == appItemsList.SSIN & a.TenantId != null & a.TenantId != a.TenantOwner);
                        output.NumberOfSubscribers = subscribersCnt;
                    }
                }
                else
                {
                    output.AppItemsList.SharingLevel = 0;
                    output.AppItemsList.UsersCount = 0;
                    output.NumberOfSubscribers = 0;
                }
                if (!string.IsNullOrEmpty(appItemsList.LastModificationTime.ToString()))
                    output.LastModifiedDate = DateTime.Parse(appItemsList.LastModificationTime.ToString());
                //MMT33-2
                return output;
            }
        }

        public async Task<GetAppItemsListForEditOutput> CreateOrEdit(CreateOrEditAppItemsListDto input)
        {
            if (input.Id == null)
            {
                return await Create(input);
            }
            else
            {
                return await Update(input);
            }
        }

        public async Task SaveState(CreateOrEditAppItemsListDto input)
        {
            if (input != null && input.Id > 0)
            {
                await EnsureListEditable((long)input.Id);
                var appItemListCurrent = await _appItemsListRepository.FirstOrDefaultAsync((long)input.Id);

                //ObjectMapper.Map(input, appItemList);
                var appItemList = ObjectMapper.Map<AppItemsList>(input);
                if (appItemList != null)
                {
                    var jsonString = Newtonsoft.Json.JsonConvert.SerializeObject(appItemList);
                    if (!string.IsNullOrEmpty(jsonString))
                    {
                        await _appEntitiesAppService.SetAppEntityState(appItemListCurrent.EntityId, jsonString);
                        await ChangeStatus(appItemListCurrent.Id, StatusEnum.DRAFT.ToString());
                    }
                    // look Hassan, should not update the item list
                    //_appItemsListRepository
                }
            }
        }

        public async Task ChangeStatus(long itemListId, string status)
        {
            if (string.Equals(status, "DISCONTINUED", StringComparison.OrdinalIgnoreCase))
                throw new UserFriendlyException("Use the Discontinue action to discontinue a list.");
            List<GetSycEntityObjectStatusForViewDto> statusList = new List<GetSycEntityObjectStatusForViewDto>();
            if (status != null)
            {
                statusList = _sycEntityObjectStatusesAppService.GetAll(new SystemObjects.Dtos.GetAllSycEntityObjectStatusesInput { SydObjectCodeFilter = "ITEMS-LIST", CodeFilter = status }).Result.Items.ToList();
            }
            var itemList = await _appItemsListRepository.GetAll().Include(x => x.EntityFk).FirstOrDefaultAsync(e => e.Id == itemListId);
            if (itemList?.EntityFk?.EntityObjectStatusCode == "DISCONTINUED")
                throw new UserFriendlyException("A discontinued list cannot be changed.");
            if (itemList != null && itemList.Id > 0)
            {
                var appItemsDetailsCount = await _appItemsListDetailRepository.CountAsync(x => x.ItemsListId == itemList.Id);
                var entityObject = await _appEntityRepository.FirstOrDefaultAsync(e => e.Id == itemList.EntityId);
                if (entityObject != null && entityObject.Id > 0)
                {
                    bool setNullStatus = status == StatusEnum.ACTIVE.ToString() && appItemsDetailsCount == 0;
                    entityObject.EntityObjectStatusId = setNullStatus ? null : statusList?[0]?.SycEntityObjectStatus?.Id;
                    entityObject.EntityObjectStatusCode = setNullStatus ? null : statusList?[0]?.SycEntityObjectStatus?.Code;
                }
            }
        }

        public async Task<GetStatusResult> GetStatus(long itemListId)
        {
            var itemList = await _appItemsListRepository.GetAll()
                .Where(x => x.Id == itemListId).Include(e => e.EntityFk)
                .FirstOrDefaultAsync();
            return new GetStatusResult() { Code = itemList.EntityFk.EntityObjectStatusCode, Id = itemList.EntityFk.EntityObjectStatusId };
        }

        public async Task Cancel(long id)
        {
            if (id > 0)
            {
                await EnsureListEditable(id);
                var appItemlist = await _appItemsListRepository.FirstOrDefaultAsync(id);
                var appItemlistDetails = _appItemsListDetailRepository.GetAll().Where(e => e.ItemsListId == id).ToList();
                //6.1 Hard delete lines with status “ToBeAdded”
                _appItemsListDetailRepository.Delete(e => e.State == StateEnum.ToBeAdded.ToString() && e.ItemsListId == id);

                //6.2 Change lines “ToBeRemoved” to ""Active"".
                appItemlistDetails.Where(e => e.State == StateEnum.ToBeRemoved.ToString()).ToList().ForEach(e => e.State = StateEnum.ActiveOrEmpty.ToString());

                //6.3 ChangeStatus(ChangeStatusAppItemsListDto input) with Active.
                await CurrentUnitOfWork.SaveChangesAsync();
                await ChangeStatus(id, StatusEnum.ACTIVE.ToString());

                //6.4 Delete any related rows in AppEntititesTemp.
                await _appEntitiesAppService.SetAppEntityState(appItemlist.EntityId, "");

            }
        }

        public async Task SaveSelection(long itemListId, Guid key)
        {
            await EnsureListEditable(itemListId);
            //5.1 Validate selected products if they exist in the product list.
            var itemsExist = _appItemsListDetailRepository.GetAll().Where(e => e.ItemsListId == itemListId).ToList();
            List<long> itemsExistIds = new List<long>();
            if (itemsExist != null && itemsExist.Count > 0)
            {
                itemsExistIds = itemsExist.Select(x => x.ItemId).ToList();
            }
            {
                var majorList = _appItemSelectorRepository.GetAll().Where(e => e.Key == key && !itemsExistIds.Contains(e.SelectedId)).ToList();
                if (majorList != null && majorList.Count > 0)
                {
                    var majorListIds = majorList.Select(x => x.SelectedId).ToList();
                    var majorListVariations = _appItemRepository.GetAll().Where(x => majorListIds.Contains((long)x.ParentId)).Select(x => x.Id);
                    //5.3 For each product to add call, CreateOrEditItem(), to add item with DraftStatus as ToBeAdded
                    List<AppItemsListDetail> appItemsListDetailsMajorList = majorList.Select(e => new AppItemsListDetail { ItemId = e.SelectedId, ItemsListId = itemListId, State = StateEnum.ToBeAdded.ToString() }).ToList();
                    List<AppItemsListDetail> appItemsListDetailsVariationList = majorListVariations.Select(id => new AppItemsListDetail { ItemId = id, ItemsListId = itemListId, State = StateEnum.ToBeAdded.ToString() }).ToList();
                    //List<AppItemsListDetail> appItemsListDetailsList = new List<AppItemsListDetail>();

                    foreach (var x in appItemsListDetailsMajorList)
                    {
                        await _appItemsListDetailRepository.InsertAsync(x);
                    }
                    foreach (var x in appItemsListDetailsVariationList)
                    {
                        await _appItemsListDetailRepository.InsertAsync(x);
                    }


                    //appItemsListDetailsList.AddRange(appItemsListDetailsMajorList);
                    //appItemsListDetailsList.AddRange(appItemsListDetailsVariationList);

                    //var dbContext = UnitOfWorkManager.Current.GetDbContext<onetouchDbContext>(null, null);
                    //if (appItemsListDetailsList.Count() > 0)
                    //   dbContext.AppItemsListDetails.UpdateRange(appItemsListDetailsList);

                    //if (appItemsListDetailsList.Count() > 0 )
                    //   await dbContext.BulkSaveChangesAsync();

                }
                _appItemSelectorRepository.HardDelete(e => e.Key == key);
            }

            //5.2 If it does not exist, add to PL with and their variations then remove them from the APP ITEMSELECTOR table.

            //5.4 change the status of the header to draft
            await ChangeStatus(itemListId, "DRAFT");
        }

        public async Task MarItemsAs(long itemListId, long itemId, StateEnum state)
        {
            if (itemListId > 0)
            {
                if (itemId > 0)
                {
                    var item = await _appItemsListDetailRepository.FirstOrDefaultAsync(e => e.ItemsListId == itemListId && e.ItemId == itemId);
                    if (item != null && item.Id > 0)
                    {
                        item.State = state.ToString();
                        await ChangeStatus(itemListId, StatusEnum.DRAFT.ToString());
                    }
                }
            }
        }

        public async Task MarkManyItemsAs(CreateOrEditAppItemsListItemDto[] list)
        {
            foreach (var item in list)
            {
                await MarItemsAs(item.ItemsListId, item.ItemId, item.State);
            }
        }

        [AbpAuthorize(AppPermissions.Pages_AppItemsLists_Create)]
        protected virtual async Task<GetAppItemsListForEditOutput> Create(CreateOrEditAppItemsListDto input)
        {
            //var appItemsList = ObjectMapper.Map<AppItemsList>(input);

            //if (AbpSession.TenantId != null)
            //{
            //    appItemsList.TenantId = (int)AbpSession.TenantId;
            //}

            //await _appItemsListRepository.InsertAsync(appItemsList);
            return await DoCreateOrEdit(input);

        }

        [AbpAuthorize(AppPermissions.Pages_AppItemsLists_Edit)]
        protected virtual async Task<GetAppItemsListForEditOutput> Update(CreateOrEditAppItemsListDto input)
        {
            //var appItemsList = await _appItemsListRepository.FirstOrDefaultAsync((long)input.Id);
            //ObjectMapper.Map(input, appItemsList);
            return await DoCreateOrEdit(input);
        }

        private async Task<GetAppItemsListForEditOutput> DoCreateOrEdit(CreateOrEditAppItemsListDto input)
        {
            var itemObjectId = await _helper.SystemTables.GetObjectItemId(); //check with Wael
            var productEntityObjectTypeId = await _helper.SystemTables.GetEntityObjectTypeProductId(); //check with Wael

            AppItemsList appItemlist;
            var timeStamp = DateTime.Now;
            if (input.Id == 0 || input.Id == null)
            {
                appItemlist = ObjectMapper.Map<AppItemsList>(input);
            }
            else
            {
                await EnsureListEditable((long)input.Id);
                appItemlist = await _appItemsListRepository.FirstOrDefaultAsync((long)input.Id);
                if (appItemlist == null)
                    throw new UserFriendlyException("The product list could not be found.");

                var hasDetailChanges = await _appItemsListDetailRepository.GetAll().AnyAsync(x => x.ItemsListId == appItemlist.Id &&
                    (x.State == StateEnum.ToBeAdded.ToString() || x.State == StateEnum.ToBeRemoved.ToString()));
                if (!hasDetailChanges && appItemlist.Name == input.Name && appItemlist.Code == input.Code &&
                    (appItemlist.Description ?? "") == (input.Description ?? ""))
                    timeStamp = appItemlist.TimeStamp;

                // Sharing and identity are managed by the sharing flow, not the edit form.
                var ssin = appItemlist.SSIN;
                var entityId = appItemlist.EntityId;
                var sharingLevel = appItemlist.SharingLevel;

                // Recover the original identity if an earlier edit regenerated the SSIN.
                var relationship = await _appEntitiesRelationshipRepository.GetAll().AsNoTracking()
                    .FirstOrDefaultAsync(x => x.EntityId == entityId && x.EntityTable == "AppItemsLists");
                if (relationship != null)
                {
                    var published = await _appMarketplaceItemListRepository.GetAll().AsNoTracking()
                        .FirstOrDefaultAsync(x => x.Id == relationship.RelatedEntityId && x.TenantOwner == AbpSession.TenantId);
                    if (published != null && !string.IsNullOrEmpty(published.SSIN))
                        ssin = published.SSIN;
                }

                ObjectMapper.Map(input, appItemlist);
                appItemlist.SSIN = ssin;
                appItemlist.EntityId = entityId;
                appItemlist.SharingLevel = sharingLevel;
            }

            AppEntityDto entity = new AppEntityDto();
            ObjectMapper.Map(input, entity);
            entity.Id = 0;
            entity.Code = input.Code;
            entity.ObjectId = itemObjectId;
            entity.EntityObjectTypeId = productEntityObjectTypeId;
            entity.TenantId = AbpSession.TenantId;
            //entity.EntityObjectStatusId = itemStatusId;
            entity.Id = appItemlist.EntityId;
            entity.Notes = input.Name;
            //MMT33-2[Start]
            appItemlist.TimeStamp = timeStamp;
            if (string.IsNullOrEmpty(appItemlist.SSIN))
            {
                appItemlist.SSIN = await _helper.SystemTables.GenerateSSIN(itemObjectId, entity);
            }
            entity.SSIN = appItemlist.SSIN;
            entity.TimeStamp = timeStamp;
            entity.TenantOwner = int.Parse(AbpSession.TenantId.ToString());
            //MMT33-2[End]

            var savedEntity = await _appEntitiesAppService.SaveEntity(entity);

            appItemlist.EntityId = savedEntity;
            appItemlist.TenantId = AbpSession.TenantId;
            //MMT30
            if (appItemlist.AppItemsListDetails != null)
            {
                foreach (var detItem in appItemlist.AppItemsListDetails)
                {
                    var itemobj = _appItemRepository.FirstOrDefault(a => a.Id == detItem.ItemId);
                    if (itemobj != null)
                        detItem.ItemSSIN = itemobj.SSIN;
                }
            }
            //MMT30
            long id = 0;
            if (appItemlist.Id == 0)
            {
                id = await _appItemsListRepository.InsertAndGetIdAsync(appItemlist);
            }
            else
            {
                id = appItemlist.Id;
                //var appItemlist1 = await _appItemsListRepository.FirstOrDefaultAsync(id);
                var appItemlistDetails = _appItemsListDetailRepository.GetAll().Where(e => e.ItemsListId == id).ToList();
                //MMT30
                if (appItemlistDetails != null)
                {
                    foreach (var detItem in appItemlistDetails)
                    {
                        var itemobj = _appItemRepository.FirstOrDefault(a => a.Id == detItem.ItemId);
                        if (itemobj != null)
                            detItem.ItemSSIN = itemobj.SSIN;
                    }
                }
                //MMT30
                //6.1 Delete lines with state removed
                var removedItemIds = appItemlistDetails.Where(e => e.State == StateEnum.ToBeRemoved.ToString())
                    .Select(e => e.ItemId).ToArray();
                _appItemsListDetailRepository.Delete(e => e.ItemsListId == id &&
                    (e.State == StateEnum.ToBeRemoved.ToString() ||
                     (e.ItemFK.ParentId.HasValue && removedItemIds.Contains(e.ItemFK.ParentId.Value))));

                //6.2 Change lines “ToBeAdded” to ""Active"".
                appItemlistDetails.Where(e => e.State == StateEnum.ToBeAdded.ToString()).ToList().ForEach(e => e.State = StateEnum.ActiveOrEmpty.ToString());
            }
            if (id > 0)
            {
                //6.3 ChangeStatus(ChangeStatusAppItemsListDto input) with Active.
                await CurrentUnitOfWork.SaveChangesAsync();
                await ChangeStatus(id, StatusEnum.ACTIVE.ToString());

                //6.4 Delete any related rows in AppEntititesTemp.
                await _appEntitiesAppService.SetAppEntityState(appItemlist.EntityId, "");

            }
            await CurrentUnitOfWork.SaveChangesAsync();
            return await GetAppItemsListForEdit(new EntityDto<long>(appItemlist.Id));
        }

        public async Task CreateOrEditItem(CreateOrEditAppItemsListItemDto input)
        {
            await EnsureListEditable(input.ItemsListId);
            //set detail id
            input.Id = await GetItemsListDetailId(input.ItemId, input.ItemsListId);
            foreach (var item in input.AppItemsListItemVariations)
            {
                item.Id = await GetItemsListDetailId(item.ItemId, input.ItemsListId);
            }

            //Save parent product
            AppItemsListDetail appItemlistDetail;
            if (input.Id == 0)
            {
                appItemlistDetail = ObjectMapper.Map<AppItemsListDetail>(input);
            }
            else
            {
                appItemlistDetail = await _appItemsListDetailRepository.FirstOrDefaultAsync(input.Id);
                ObjectMapper.Map(input, appItemlistDetail);
                appItemlistDetail.ItemsListId = input.ItemsListId;
            }
            //MMT30
            if (appItemlistDetail != null)
            {
                var itemobj = _appItemRepository.FirstOrDefault(a => a.Id == appItemlistDetail.ItemId);
                if (itemobj != null)
                    appItemlistDetail.ItemSSIN = itemobj.SSIN;

            }
            //MMT30
            if (appItemlistDetail.Id == 0)
                await _appItemsListDetailRepository.InsertAsync(appItemlistDetail);

            //Save variatons products
            if (input.AppItemsListItemVariations.Count() > 0)
            {
                foreach (var v in input.AppItemsListItemVariations)
                {
                    AppItemsListDetail variationDetail;
                    if (v.Id == 0)
                    {
                        variationDetail = ObjectMapper.Map<AppItemsListDetail>(v);
                        variationDetail.ItemsListId = input.ItemsListId;
                    }
                    else
                    {
                        variationDetail = await _appItemsListDetailRepository.FirstOrDefaultAsync(v.Id);
                        ObjectMapper.Map(v, variationDetail);
                    }

                    //MMT30
                    if (variationDetail != null)
                    {

                        var itemobj = _appItemRepository.FirstOrDefault(a => a.Id == variationDetail.ItemId);
                        if (itemobj != null)
                            variationDetail.ItemSSIN = itemobj.SSIN;

                    }
                    //MMT30

                    if (variationDetail.Id == 0)
                    {
                        var newRecord = await _appItemsListDetailRepository.InsertAsync(variationDetail);
                        await CurrentUnitOfWork.SaveChangesAsync();
                        v.Id = newRecord.Id;
                    }

                }
            }

            if (input.Id != 0)
            {
                //delete not exists ItemsListDetails
                var existedIds = input.AppItemsListItemVariations.Select(x => x.Id).ToArray();
                var tmpList = existedIds.ToList();
                tmpList.Add(input.Id);
                var finalIds = tmpList.ToArray();
                await _appItemsListDetailRepository.DeleteAsync(x => x.ItemsListId == input.ItemsListId && x.ItemFK.ParentId == input.ItemId &&
                    x.State == StateEnum.ToBeAdded.ToString() && !finalIds.Contains(x.Id));
            }
        }

        private async Task SaveSharingOptions(PublishItemOptions input)
        {
            //var item = await _appItemRepository.GetAll().Include(x=>x.ItemSharingFkList).FirstOrDefaultAsync(x=>x.Id==input.ListingItemId);

            //item.SharingLevel = input.SharingLevel;

            ////save ItemSharing
            if (input.ItemSharing != null)
            {
                foreach (var sharingDto in input.ItemSharing)
                {
                    AppItemSharing sharing;
                    if (sharingDto.Id == 0)
                    {
                        sharing = ObjectMapper.Map<AppItemSharing>(sharingDto);
                    }
                    else
                    {
                        sharing = await _appItemSharingRepository.FirstOrDefaultAsync((long)sharingDto.Id);
                        ObjectMapper.Map(sharingDto, sharing);
                    }
                    sharing.ItemListId = input.ItemListId;
                    if (sharing.Id == 0 && (sharing.SharedTenantId != 0 || sharing.SharedUserId != 0 || string.IsNullOrEmpty(sharing.SharedUserEMail)))
                        await _appItemSharingRepository.InsertAsync(sharing);
                }

                ////delete not existed item sharing
                var sharingIds = input.ItemSharing.Select(x => x.Id).ToArray();
                if (sharingIds != null)
                    await _appItemSharingRepository.DeleteAsync(x => x.ItemListId == input.ItemListId && !sharingIds.Contains(x.Id));
            }
        }

        private async Task<bool> ListContentDiffers(AppItemsList local, AppMarketplaceItemLists.AppMarketplaceItemLists published)
        {
            if (local.TimeStamp > published.TimeStamp ||
                !string.Equals(local.Name ?? "", published.Name ?? "", StringComparison.Ordinal) ||
                !string.Equals(local.Description ?? "", published.Description ?? "", StringComparison.Ordinal))
                return true;
            return await ListMembershipDiffers(local.Id, published.Id);
        }

        private async Task<bool> ListMembershipDiffers(long localListId, long publishedListId)
        {
            var localSsins = await _appItemsListDetailRepository.GetAll()
                .Where(x => x.ItemsListId == localListId)
                .Select(x => string.IsNullOrEmpty(x.ItemFK.SSIN) ? x.ItemSSIN : x.ItemFK.SSIN)
                .Where(x => x != null && x != "").Distinct().ToListAsync();
            var publishedSsins = await _appMarketplaceItemsListDetailRepository.GetAll()
                .Where(x => x.AppMarketplaceItemsListId == publishedListId)
                .Select(x => string.IsNullOrEmpty(x.ItemFK.SSIN) ? x.AppMarketplaceItemSSIN : x.ItemFK.SSIN)
                .Where(x => x != null && x != "").Distinct().ToListAsync();
            var aliases = await GetPublishedProductSsinAliases(localSsins);
            var normalized = localSsins.Select(ssin => aliases.TryGetValue(ssin, out var published) ? published : ssin);
            return !new HashSet<string>(normalized).SetEquals(publishedSsins);
        }

        private async Task<Dictionary<string, string>> GetPublishedProductSsinAliases(IEnumerable<string> ssins)
        {
            var keys = ssins.Where(x => !string.IsNullOrWhiteSpace(x)).Distinct().ToArray();
            var products = await _appMarketplaceItem.GetAll()
                .Where(x => keys.Contains(x.SSIN) || keys.Contains(x.Code))
                .Select(x => new { x.SSIN, x.Code }).ToListAsync();
            var aliases = new Dictionary<string, string>();
            foreach (var product in products.Where(x => !string.IsNullOrWhiteSpace(x.SSIN)))
                aliases[product.SSIN] = product.SSIN;
            foreach (var product in products.Where(x => !string.IsNullOrWhiteSpace(x.SSIN) && !string.IsNullOrWhiteSpace(x.Code)))
                aliases.TryAdd(product.Code, product.SSIN);
            return aliases;
        }

        private async Task<AppMarketplaceItemLists.AppMarketplaceItemLists> FindPublishedList(AppItemsList localList)
        {
            var relatedIds = _appEntitiesRelationshipRepository.GetAll().AsNoTracking()
                .Where(x => x.EntityId == localList.EntityId && x.EntityTable == "AppItemsLists")
                .Select(x => x.RelatedEntityId);
            var publishedLists = _appMarketplaceItemListRepository.GetAll().AsNoTracking()
                .Include(x => x.ItemSharingFkList).ThenInclude(x => x.UserFk)
                .Where(x => x.TenantOwner == localList.TenantId);
            var published = await publishedLists.FirstOrDefaultAsync(x => relatedIds.Contains(x.Id));
            if (published == null && !string.IsNullOrWhiteSpace(localList.SSIN))
                published = await publishedLists.FirstOrDefaultAsync(x => x.SSIN == localList.SSIN || x.Code == localList.SSIN);
            return published;
        }

        public async Task<PublishItemOptions> GetPublishOptions(EntityDto<long> input)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                var localList = await _appItemsListRepository.GetAll()
                    .Include(x => x.ItemSharingFkList).ThenInclude(x => x.UserFk)
                    .FirstOrDefaultAsync(x => x.Id == input.Id && x.TenantId == AbpSession.TenantId);
                onetouch.AppMarketplaceItemLists.AppMarketplaceItemLists marketplaceList = null;
                if (localList != null)
                {
                    marketplaceList = await FindPublishedList(localList);
                }
                else
                {
                    marketplaceList = await _appMarketplaceItemListRepository.GetAll()
                        .Include(x => x.ItemSharingFkList).ThenInclude(x => x.UserFk)
                        .FirstOrDefaultAsync(x => x.Id == input.Id && x.TenantOwner == AbpSession.TenantId);
                }

                if (marketplaceList == null)
                    return null;

                var sharingDtos = ObjectMapper.Map<List<ItemSharingDto>>(marketplaceList.ItemSharingFkList);

                var options = new PublishItemOptions
                {
                    ItemListId = input.Id,
                    SharingLevel = marketplaceList.SharingLevel,
                    ItemSharing = sharingDtos ?? new List<ItemSharingDto>(),
                };
                options.UsedByOtherCustomers = await IsUsedByOtherCustomers(marketplaceList.SSIN);
                options.NumberOfSubscribers = await _appItemsListRepository.GetAll()
                    .Where(x => x.SSIN == marketplaceList.SSIN && x.TenantId != AbpSession.TenantId)
                    .Select(x => x.TenantId).Distinct().CountAsync();

                foreach (var itemSharing in options.ItemSharing)
                {
                    var user = marketplaceList.ItemSharingFkList?.FirstOrDefault(x => x.SharedUserId == itemSharing.SharedUserId)?.UserFk;
                    if (user?.TenantId != null)
                        itemSharing.SharedUserTenantName = TenantManager.Tenants
                            .FirstOrDefault(x => x.Id == user.TenantId)?.TenancyName;
                }
                return options;
            }
        }

        [AbpAuthorize(AppPermissions.Pages_AppItemsLists_Delete)]
        public async Task Delete(EntityDto<long> input)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                var list = await _appItemsListRepository.GetAll()
                    .FirstOrDefaultAsync(x => x.Id == input.Id && x.TenantId == AbpSession.TenantId);
                if (list == null)
                    throw new UserFriendlyException("Item list not found.");
                await EnsureCanStopSharing(list);

                await RemovePublishedList(list);
                list.SharingLevel = 0;
                await CurrentUnitOfWork.SaveChangesAsync();
                await _appEntitiesRelationshipRepository.DeleteAsync(x => x.EntityId == list.EntityId);
                await _appItemsListDetailRepository.DeleteAsync(x => x.ItemsListId == list.Id);
                await _appItemsListRepository.DeleteAsync(list.Id);
                await _appEntityRepository.DeleteAsync(list.EntityId);
            }
        }

        // Called only after ownership and customer usage have been checked.
        private async Task RemovePublishedList(AppItemsList list)
        {
            if (string.IsNullOrWhiteSpace(list.SSIN)) return;
            var published = await _appMarketplaceItemListRepository.GetAll()
                .FirstOrDefaultAsync(x => x.SSIN == list.SSIN && x.TenantOwner == AbpSession.TenantId);
            if (published == null) return;

            await _appMarketplaceItemSharing.DeleteAsync(x => x.AppMarketplaceItemListId == published.Id);
            await _appMarketplaceItemsListDetailRepository.DeleteAsync(x => x.AppMarketplaceItemsListId == published.Id);
            await _appEntitiesRelationshipRepository.DeleteAsync(x => x.EntityId == list.EntityId && x.RelatedEntityId == published.Id);
            await _appMarketplaceItemListRepository.DeleteAsync(published.Id);
        }

        private async Task EnsureListEditable(long id)
        {
            var list = await _appItemsListRepository.GetAll().Include(x => x.EntityFk)
                .FirstOrDefaultAsync(x => x.Id == id && x.TenantId == AbpSession.TenantId);
            if (list == null)
                throw new UserFriendlyException("Item list not found.");
            if (list.EntityFk?.EntityObjectStatusCode == "DISCONTINUED")
                throw new UserFriendlyException("A discontinued list cannot be changed.");
        }

        private async Task EnsureCanStopSharing(AppItemsList list)
        {
            if (await IsUsedByOtherCustomers(list.SSIN))
                throw new UserFriendlyException("This list is used by other customers. Discontinue it instead.");
        }

        private async Task<bool> IsUsedByOtherCustomers(string ssin)
        {
            if (string.IsNullOrWhiteSpace(ssin)) return false;
            var publishedByOther = await _appMarketplaceItemListRepository.GetAll()
                .AnyAsync(x => x.SSIN == ssin && x.TenantOwner != AbpSession.TenantId);
            if (publishedByOther) return false;
            return await _appItemsListRepository.GetAll()
                .AnyAsync(x => x.SSIN == ssin && x.TenantId != AbpSession.TenantId);
        }

        [AbpAuthorize(AppPermissions.Pages_AppItemsLists_Edit)]
        public async Task DiscontinueItemList(long itemListId)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                var list = await _appItemsListRepository.GetAll()
                    .FirstOrDefaultAsync(x => x.Id == itemListId && x.TenantId == AbpSession.TenantId);
                if (list == null || string.IsNullOrWhiteSpace(list.SSIN))
                    throw new UserFriendlyException("Item list not found.");
                var published = await _appMarketplaceItemListRepository.GetAll()
                    .FirstOrDefaultAsync(x => x.SSIN == list.SSIN);
                if ((published != null && published.TenantOwner != AbpSession.TenantId) ||
                    (published == null && await IsUsedByOtherCustomers(list.SSIN)))
                    throw new UserFriendlyException("Only the list owner can discontinue this list.");

                var itemStatus = await _sycEntityObjectStatusesAppService.GetAll(
                    new GetAllSycEntityObjectStatusesInput { SydObjectCodeFilter = "ITEM", CodeFilter = "DISCONTINUED" });
                var listStatus = await _sycEntityObjectStatusesAppService.GetAll(
                    new GetAllSycEntityObjectStatusesInput { SydObjectCodeFilter = "ITEMS-LIST", CodeFilter = "DISCONTINUED" });
                var itemStatusId = itemStatus.Items.FirstOrDefault()?.SycEntityObjectStatus.Id;
                var listStatusId = listStatus.Items.FirstOrDefault()?.SycEntityObjectStatus.Id;
                if (!itemStatusId.HasValue || !listStatusId.HasValue)
                    throw new UserFriendlyException("The discontinued item or item list status is not configured.");
                var copies = await _appItemsListRepository.GetAll().Where(x => x.SSIN == list.SSIN).ToListAsync();
                var entityIds = copies.Select(x => x.EntityId).ToList();
                var copyIds = copies.Select(x => x.Id).ToList();
                var itemSSINs = await _appItemsListDetailRepository.GetAll()
                    .Where(x => copyIds.Contains(x.ItemsListId))
                    .Select(x => x.ItemSSIN != null && x.ItemSSIN != "" ? x.ItemSSIN : x.ItemFK.SSIN).Distinct().ToListAsync();
                itemSSINs = itemSSINs.Where(x => !string.IsNullOrWhiteSpace(x)).ToList();
                var listEntities = await _appEntityRepository.GetAll()
                    .Where(x => entityIds.Contains(x.Id)).ToListAsync();
                foreach (var entity in listEntities)
                {
                    entity.EntityObjectStatusCode = "DISCONTINUED";
                    entity.EntityObjectStatusId = listStatusId;
                }
                var itemEntities = await _appEntityRepository.GetAll()
                    .Where(x => !entityIds.Contains(x.Id) && itemSSINs.Contains(x.SSIN) && x.ObjectCode == "ITEM").ToListAsync();
                foreach (var entity in itemEntities)
                {
                    entity.EntityObjectStatusCode = "DISCONTINUED";
                    entity.EntityObjectStatusId = itemStatusId;
                }
                var marketItems = await _appMarketplaceItem.GetAll()
                    .Where(x => itemSSINs.Contains(x.SSIN)).ToListAsync();
                foreach (var item in marketItems)
                {
                    item.EntityObjectStatusCode = "DISCONTINUED";
                    item.EntityObjectStatusId = itemStatusId;
                }
                if (published != null)
                {
                    published.EntityObjectStatusCode = "DISCONTINUED";
                    published.EntityObjectStatusId = listStatusId;
                }
            }
        }

        [AbpAuthorize(AppPermissions.Pages_AppItemsLists_Delete)]
        public async Task DeleteItem(long[] inputIds)
        {
            var ids = (inputIds ?? Array.Empty<long>()).Distinct().ToArray();
            if (ids.Length == 0) return;

            // Detail IDs belong to lists, so validate the parent for every requested row.
            var details = await (from detail in _appItemsListDetailRepository.GetAll()
                                 join list in _appItemsListRepository.GetAll() on detail.ItemsListId equals list.Id
                                 where ids.Contains(detail.Id) && list.TenantId == AbpSession.TenantId
                                 select new { detail.Id, list.EntityFk.EntityObjectStatusCode }).ToListAsync();
            if (details.Count != ids.Length)
                throw new UserFriendlyException("One or more item list entries could not be found.");
            if (details.Any(x => x.EntityObjectStatusCode == "DISCONTINUED"))
                throw new UserFriendlyException("A discontinued list cannot be changed.");

            await _appItemsListDetailRepository.DeleteAsync(x => ids.Contains(x.Id));
        }

        public async Task<FileDto> GetAppItemsListsToExcel(GetAllAppItemsListsForExcelInput input)
        {

            var filteredAppItemsLists = _appItemsListRepository.GetAll()
                        .WhereIf(!string.IsNullOrWhiteSpace(input.Filter), e => false || e.Code.Contains(input.Filter) || e.Name.Contains(input.Filter));

            var query = (from o in filteredAppItemsLists
                         select new GetAppItemsListForViewDto()
                         {
                             AppItemsList = new AppItemsListDto
                             {
                                 Code = o.Code,
                                 Name = o.Name,
                                 SharingLevel = o.SharingLevel,
                                 Id = o.Id
                             }
                         });

            var appItemsListListDtos = await query.ToListAsync();

            return _appItemsListsExcelExporter.ExportToFile(appItemsListListDtos);
        }

        [AbpAuthorize(AppPermissions.Pages_AccountInfo_Publish)]
        public async Task Publish(PublishItemOptions input)
        {
            ShareItemListOptions input1 = new ShareItemListOptions();
            input1.ItemListId = input.ItemListId;
            input1.ItemSharing = input.ItemSharing;
            input1.SharingLevel = input.SharingLevel;
            input1.Message = input.Message;
            input1.ItemListId = int.Parse(input.ListingItemId.ToString());
            await ShareItemList(input1);
            return;
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                await SaveSharingOptions(input);

                var itemsList = await _appItemsListRepository.GetAll().Include(x => x.EntityFk).Include(x => x.AppItemsListDetails)
                    .AsNoTracking().FirstOrDefaultAsync(x => x.Id == input.ItemListId);

                //get entityRelation
                AppEntitiesRelationship entitiesRelationship = await _appEntitiesRelationshipRepository.GetAll().AsNoTracking().FirstOrDefaultAsync(x => x.EntityId == itemsList.EntityId);

                //get publishedItemsList
                AppItemsList publishItemsList = new AppItemsList();
                if (entitiesRelationship != null)
                    publishItemsList = await _appItemsListRepository.GetAll().FirstOrDefaultAsync(x => x.EntityId == entitiesRelationship.RelatedEntityId);

                if (publishItemsList == null || publishItemsList.Id == 0)
                {
                    publishItemsList = ObjectMapper.Map<AppItemsList>(itemsList);
                    publishItemsList.EntityId = 0;
                    //MMT
                    publishItemsList.TenantId = null;
                    //MMt
                }
                else
                {
                    var publishEntityId = publishItemsList.EntityId;
                    ObjectMapper.Map(itemsList, publishItemsList);
                    publishItemsList.AppItemsListDetails = null;
                    publishItemsList.EntityId = publishEntityId;

                }

                publishItemsList.SharingLevel = input.SharingLevel;

                AppEntityDto entityDto = new AppEntityDto();
                ObjectMapper.Map(itemsList.EntityFk, entityDto);
                entityDto.Id = 0;
                //MMT
                entityDto.TenantId = null;
                //MMt
                if (publishItemsList != null)
                {
                    //newitem.Id = publishItem.Id;
                    entityDto.Id = publishItemsList.EntityId;
                    entityDto.Code = publishItemsList.Code;
                }

                var savedEntity = await _appEntitiesAppService.SaveEntity(entityDto);

                publishItemsList.EntityId = savedEntity;
                if (publishItemsList.Id == 0)
                {
                    if (entitiesRelationship == null)
                    {
                        entitiesRelationship = new AppEntitiesRelationship { EntityId = itemsList.EntityId, EntityTable = "AppItemsLists", RelatedEntityId = savedEntity, TenantId = null };
                        entitiesRelationship = _appEntitiesRelationshipRepository.Insert(entitiesRelationship);
                    }

                    publishItemsList = await _appItemsListRepository.InsertAsync(publishItemsList);
                    await CurrentUnitOfWork.SaveChangesAsync();
                }

                //Delete removed child items
                var publishedDetails = _appItemsListDetailRepository.GetAll().AsNoTracking().Where(x => x.ItemsListId == publishItemsList.Id);
                var existedIds = publishedDetails.Select(x => x.Id).ToArray();

                var itemIds = itemsList.AppItemsListDetails.Select(x => x.ItemId).ToArray();

                var toBeDeletedIds = _appItemsListDetailRepository.GetAll().Where(x => existedIds.Contains(x.Id) && (!itemIds.Contains((long)x.ItemId))).Select(x => x.Id).ToArray();

                await _appItemsListDetailRepository.DeleteAsync(x => toBeDeletedIds.Contains(x.Id));
                //

                //Save details
                foreach (var child in itemsList.AppItemsListDetails)
                {
                    AppItemsListDetail publishChild = new AppItemsListDetail(); ;
                    //if (publishItemsList != null && publishItemsList.AppItemsListDetails != null)
                    publishChild = publishedDetails.FirstOrDefault(x => x.ItemId == child.ItemId);

                    if (publishChild == null)
                    {
                        publishChild = new AppItemsListDetail();
                        ObjectMapper.Map(child, publishChild);
                        publishChild.Id = 0;
                        publishChild.ItemsListId = publishItemsList.Id;

                        if (publishChild.Id == 0)
                        {
                            publishChild = await _appItemsListDetailRepository.InsertAsync(publishChild);
                            await CurrentUnitOfWork.SaveChangesAsync();
                        }
                    }

                }
            }
            //send notification to the users
            //await _appNotifier.SharedProduct(tenant);

        }
        //MMT33-2
        [AbpAuthorize(AppPermissions.Pages_AppItemsLists_Publish)]
        public async Task UnHideItemList(long itemListId)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                var appItemList = await _appItemsListRepository.GetAll().AsNoTracking().FirstOrDefaultAsync(x => x.Id == itemListId && x.TenantId == AbpSession.TenantId);
                if (appItemList != null)
                {
                    var appMarketplaceItemList = await FindPublishedList(appItemList);
                    if (appMarketplaceItemList != null && appMarketplaceItemList.EntityObjectStatusCode != "DISCONTINUED")
                    {

                        appMarketplaceItemList.SharingLevel = (appMarketplaceItemList.ItemSharingFkList != null && appMarketplaceItemList.ItemSharingFkList.Count > 0) ? byte.Parse(2.ToString()) : byte.Parse(1.ToString());
                        var trackedList = await _appMarketplaceItemListRepository.GetAsync(appMarketplaceItemList.Id);
                        trackedList.SharingLevel = appMarketplaceItemList.SharingLevel;
                    }
                }
                await CurrentUnitOfWork.SaveChangesAsync();
            }

        }
        [AbpAuthorize(AppPermissions.Pages_AppItemsLists_Publish)]
        public async Task HideItemList(long itemListId)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                var appItemList = await _appItemsListRepository.GetAll().AsNoTracking().FirstOrDefaultAsync(x => x.Id == itemListId && x.TenantId == AbpSession.TenantId);
                if (appItemList != null)
                {
                    await EnsureCanStopSharing(appItemList);
                    var appMarketplaceItemList = await FindPublishedList(appItemList);
                    if (appMarketplaceItemList != null)
                    {
                        var trackedList = await _appMarketplaceItemListRepository.GetAsync(appMarketplaceItemList.Id);
                        trackedList.SharingLevel = 4;
                    }
                }
                await CurrentUnitOfWork.SaveChangesAsync();
            }

        }
        [AbpAuthorize(AppPermissions.Pages_AppItemsLists_Publish)]
        public async Task MakeItemListPrivate(long itemListId)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                var appItemList = await _appItemsListRepository.GetAll().AsNoTracking().FirstOrDefaultAsync(x => x.Id == itemListId && x.TenantId == AbpSession.TenantId);
                if (appItemList != null)
                {
                    await EnsureCanStopSharing(appItemList);
                    var appMarketplaceItemList = await FindPublishedList(appItemList);
                    if (appMarketplaceItemList != null)
                    {
                        var trackedList = await _appMarketplaceItemListRepository.GetAsync(appMarketplaceItemList.Id);
                        trackedList.SharingLevel = 3;
                    }
                }
                await CurrentUnitOfWork.SaveChangesAsync();
            }

        }
        [AbpAuthorize(AppPermissions.Pages_AppItemsLists_Publish)]
        public async Task SyncItemList(long itemListId)
        {
            ShareItemListOptions input = new ShareItemListOptions();
            input.ItemListId = itemListId;
            input.SyncProductList = true;
            await ShareItemList(input);

        }
        //T-SII-20260212.0001
        public async Task<long> GetMainItemListID(long sharedItemListId)
        {
            if(sharedItemListId>0)
            {
                var mainItemListEntity =  await _appEntitiesRelationshipRepository.GetAll().Where(e => e.RelatedEntityId == sharedItemListId)
                                            .FirstOrDefaultAsync();
                if(mainItemListEntity != null)
                {
                    var MainItemList = await _appItemsListRepository.GetAll().Where(e => e.EntityId == mainItemListEntity.EntityId  )
                                            .FirstOrDefaultAsync();
                    if(MainItemList != null) { return MainItemList.Id; }
                }
            }

            return 0;
        }
        [AbpAuthorize(AppPermissions.Pages_AppItemsLists_Publish)]
        public async Task ShareItemList(ShareItemListOptions input)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                //await SaveSharingOptions(input);

                var itemsList = await _appItemsListRepository.GetAll().Include(x => x.EntityFk).Include(x => x.AppItemsListDetails)
                    .AsNoTracking().FirstOrDefaultAsync(x => x.Id == input.ItemListId && x.TenantId == AbpSession.TenantId);

                if (itemsList == null)
                    throw new UserFriendlyException("The product list could not be found for this tenant.");

                if (itemsList.EntityFk?.EntityObjectStatusCode == "DISCONTINUED")
                    throw new UserFriendlyException("A discontinued list cannot be shared or synchronized.");

                if (!input.SyncProductList && (input.SharingLevel == 0 || input.SharingLevel == 3 || input.SharingLevel == 4))
                    await EnsureCanStopSharing(itemsList);

                if (input.SyncProductList && itemsList.EntityFk?.EntityObjectStatusCode == StatusEnum.DRAFT.ToString())
                    throw new UserFriendlyException("Save or cancel the draft changes before synchronizing the product list.");

                //get publishedItemsList
                var existingPublication = await FindPublishedList(itemsList);
                AppMarketplaceItemLists.AppMarketplaceItemLists publishItemsList = existingPublication == null
                    ? null
                    : await _appMarketplaceItemListRepository.GetAll()
                        .FirstOrDefaultAsync(x => x.Id == existingPublication.Id && x.TenantOwner == itemsList.TenantId);

                if (input.SyncProductList && publishItemsList == null)
                    throw new UserFriendlyException("The published product list could not be found. Share the list before syncing.");
                if (input.SyncProductList && !await ListContentDiffers(itemsList, publishItemsList))
                    return;

                if (!input.SyncProductList && input.SharingLevel != 1 && input.SharingLevel != 2)
                    throw new UserFriendlyException("Select Public or Restricted before sharing the product list.");
                if (!input.SyncProductList && input.SharingLevel == 2 && (input.ItemSharing == null || input.ItemSharing.Count == 0))
                    throw new UserFriendlyException("Select at least one recipient before sharing a restricted product list.");

                if (publishItemsList == null || publishItemsList.Id == 0)
                {
                    publishItemsList = ObjectMapper.Map<onetouch.AppMarketplaceItemLists.AppMarketplaceItemLists>(itemsList);
                    publishItemsList.Id = 0;
                    publishItemsList.TenantId = null;
                    var itemObjectId = await _helper.SystemTables.GetObjectItemId();
                    publishItemsList.ObjectId = itemObjectId;
                    publishItemsList.EntityObjectTypeId = itemsList.EntityFk.EntityObjectTypeId;
                    publishItemsList.SSIN = itemsList.SSIN; // await _helper.SystemTables.GenerateSSIN(itemObjectId, null);
                    publishItemsList.Code = itemsList.SSIN;
                    publishItemsList.TenantOwner = int.Parse(itemsList.TenantId.ToString());
                }
                else
                {
                    var sharingLevel = publishItemsList.SharingLevel;
                    var publishEntityId = publishItemsList.Id;
                    var publishedSsin = publishItemsList.SSIN;
                    ObjectMapper.Map(itemsList, publishItemsList);
                    publishItemsList.AppItemsListDetails = null;
                    publishItemsList.Id = publishEntityId;
                    if (!string.IsNullOrWhiteSpace(publishedSsin))
                        publishItemsList.SSIN = publishedSsin;
                    publishItemsList.TenantId = null;
                    publishItemsList.TenantOwner = int.Parse(itemsList.TenantId.ToString());
                    publishItemsList.SharingLevel = sharingLevel ;
                }
                publishItemsList.Name = itemsList.Name;
                publishItemsList.Description = itemsList.Description;
                publishItemsList.Code = publishItemsList.SSIN;
                publishItemsList.TimeStamp = itemsList.TimeStamp;
                if (!input.SyncProductList)
                    publishItemsList.SharingLevel = input.SharingLevel;

                //if (input.SyncProductList)
                 //   publishItemsList.SharingLevel = 1;


                if (!input.SyncProductList && publishItemsList.Id != 0)
                {

                    await _appMarketplaceItemSharing.DeleteAsync(x => x.AppMarketplaceItemListId == publishItemsList.Id);
                    await CurrentUnitOfWork.SaveChangesAsync();
                }
                if (!input.SyncProductList)
                {
                    publishItemsList.ItemSharingFkList = new List<AppMarketplaceItemSharings>();
                    foreach (var sharingDto in input.ItemSharing ?? new List<ItemSharingDto>())
                    {
                        // Existing rows were deleted above, so DTO IDs are stale. Recreate
                        // each row with a new key instead of attaching a deleted entity.
                        var sharing = ObjectMapper.Map<AppMarketplaceItemSharings>(sharingDto);
                        sharing.Id = 0;
                        publishItemsList.ItemSharingFkList.Add(sharing);

                    }
                }

                //var savedEntity = await _appEntitiesAppService.SaveEntity(entityDto);

                //publishItemsList.EntityId = savedEntity;
                if (publishItemsList.Id == 0)
                {
                    publishItemsList.AppItemsListDetails = null;
                    publishItemsList = await _appMarketplaceItemListRepository.InsertAsync(publishItemsList);
                    await CurrentUnitOfWork.SaveChangesAsync();
                }
                if (!await _appEntitiesRelationshipRepository.GetAll().AnyAsync(x => x.EntityId == itemsList.EntityId &&
                    x.EntityTable == "AppItemsLists" && x.RelatedEntityId == publishItemsList.Id))
                {
                    await _appEntitiesRelationshipRepository.InsertAsync(new AppEntitiesRelationship
                    {
                        EntityId = itemsList.EntityId,
                        EntityTable = "AppItemsLists",
                        RelatedEntityId = publishItemsList.Id,
                        TenantId = null
                    });
                }
                //T-SII-20260214.0001,1 MMT 02/25/2026 – Product List: “Notify People” Option Not Functioning in Restricted Share[Start]
                if (input.ItemSharing != null && input.ItemSharing.Count > 0)
                {
                    foreach (var sharingDto in input.ItemSharing)
                    {
                        // Tenant and email recipients do not have a user ID to notify.
                        if (!sharingDto.SharedUserId.HasValue || sharingDto.SharedUserId.Value <= 0)
                            continue;

                        var user = await UserManager.GetUserByIdAsync(sharingDto.SharedUserId.Value);
                        if (user?.TenantId != null)
                            await _appNotifier.SendMessageAsync(new Abp.UserIdentifier(user.TenantId.Value, sharingDto.SharedUserId.Value),
                               itemsList.Name.TrimEnd() + " " + L("SharedWithYou"),
                               Abp.Notifications.NotificationSeverity.Info,
                               new Abp.Domain.Entities.EntityIdentifier(typeof(AppMarketplaceItemList), publishItemsList.Id));
                    }
                }
                //T-SII-20260214.0001,1 MMT 02/25/2026 – Product List: “Notify People” Option Not Functioning in Restricted Share[End]
                //Delete removed child items
                var publishedDetails = await _appMarketplaceItemsListDetailRepository.GetAll()
                    .AsNoTracking()
                    .Where(x => x.AppMarketplaceItemsListId == publishItemsList.Id)
                    .ToListAsync();
                var itemIds = itemsList.AppItemsListDetails.Select(x => x.ItemId).ToArray();
                var localItemsById = (await _appItemRepository.GetAll()
                        .Where(x => itemIds.Contains(x.Id))
                        .ToListAsync())
                    .ToDictionary(x => x.Id);
                var productSSINs = itemsList.AppItemsListDetails
                    .Select(x => localItemsById.TryGetValue(x.ItemId, out var product) && !string.IsNullOrWhiteSpace(product.SSIN)
                        ? product.SSIN : x.ItemSSIN)
                    .Where(x => !string.IsNullOrWhiteSpace(x))
                    .Distinct()
                    .ToList();
                var productAliases = await GetPublishedProductSsinAliases(productSSINs);
                var productSSINSet = new HashSet<string>(productSSINs.Select(ssin =>
                    productAliases.TryGetValue(ssin, out var publishedSsin) ? publishedSsin : ssin));
                var toBeDeletedIds = publishedDetails
                    .Where(x => !productSSINSet.Contains(x.AppMarketplaceItemSSIN))
                    .Select(x => x.Id)
                    .ToArray();
                if (toBeDeletedIds.Length > 0)
                    await _appMarketplaceItemsListDetailRepository.DeleteAsync(x => toBeDeletedIds.Contains(x.Id));
                var publishedSSINs = new HashSet<string>(publishedDetails
                    .Where(x => productSSINSet.Contains(x.AppMarketplaceItemSSIN))
                    .Select(x => x.AppMarketplaceItemSSIN));

                var marketplaceItemsBySSIN = (await _appMarketplaceItem.GetAll()
                        .Where(x => productSSINSet.Contains(x.SSIN) || productSSINs.Contains(x.Code))
                        .ToListAsync())
                    .Where(x => !string.IsNullOrWhiteSpace(x.SSIN))
                    .GroupBy(x => x.SSIN)
                    .ToDictionary(x => x.Key, x => x.First());
                var localItemsBySSIN = localItemsById.Values
                    .GroupBy(x => x.SSIN)
                    .Where(x => !string.IsNullOrWhiteSpace(x.Key))
                    .ToDictionary(x => x.Key, x => x.First());

                //Save details
                foreach (var child in itemsList.AppItemsListDetails)
                {
                    localItemsById.TryGetValue(child.ItemId, out var item);
                    var sourceSSIN = string.IsNullOrWhiteSpace(item?.SSIN) ? child.ItemSSIN : item.SSIN;
                    var itemSSIN = sourceSSIN != null && productAliases.TryGetValue(sourceSSIN, out var publishedSsin)
                        ? publishedSsin : sourceSSIN;
                    if (!string.IsNullOrWhiteSpace(itemSSIN) && !publishedSSINs.Contains(itemSSIN))
                    {
                        AppMarketplaceItems.AppMarketplaceItems marketplaceItem = null;
                        if (!string.IsNullOrWhiteSpace(itemSSIN))
                            marketplaceItemsBySSIN.TryGetValue(itemSSIN, out marketplaceItem);
                        //T-SII-20231205.0004,1 MMT 01/01/2024 -Products List - internal error while sharing the products list[Start]
                        if (marketplaceItem == null)
                        {
                            if (!string.IsNullOrWhiteSpace(itemSSIN))
                                localItemsBySSIN.TryGetValue(sourceSSIN, out item);
                            if (item != null)
                            {
                                if (item.ParentId == null)
                                {
                                    await _appItemsAppService.ShareProduct(new SharingItemOptions
                                    { AppItemId = item.Id, SharingLevel = 1, ItemSharing = new List<ItemSharingDto>() });
                                    marketplaceItem = await _appMarketplaceItem.GetAll().FirstOrDefaultAsync(x =>
                                        x.SSIN == item.SSIN || x.Code == item.SSIN ||
                                        (x.ManufacturerCode == item.Code && x.TenantOwner == item.TenantId));
                                    if (marketplaceItem == null)
                                        continue;
                                    if (!string.IsNullOrWhiteSpace(marketplaceItem.SSIN))
                                        marketplaceItemsBySSIN[marketplaceItem.SSIN] = marketplaceItem;
                                }
                                else
                                {
                                    await _appItemsAppService.ShareProduct(new SharingItemOptions
                                    { AppItemId = long.Parse(item.ParentId.ToString()), SharingLevel = 1, ItemSharing = new List<ItemSharingDto>(), SyncProduct = true });
                                    marketplaceItem = await _appMarketplaceItem.GetAll().FirstOrDefaultAsync(x =>
                                        x.SSIN == item.SSIN || x.Code == item.SSIN ||
                                        (x.ManufacturerCode == item.Code && x.TenantOwner == item.TenantId));
                                    if (marketplaceItem == null)
                                        continue;
                                    if (!string.IsNullOrWhiteSpace(marketplaceItem.SSIN))
                                        marketplaceItemsBySSIN[marketplaceItem.SSIN] = marketplaceItem;
                                }
                            }
                            else
                                continue;
                        }
                        //T-SII-20231205.0004,1 MMT 01/01/2024 -Products List - internal error while sharing the products list[End]
                        var publishChild = new AppMarketplaceItemsListDetails();
                        ObjectMapper.Map(child, publishChild);
                        publishChild.Id = 0;
                        publishChild.AppMarketplaceItemsListId = publishItemsList.Id;
                        if (marketplaceItem != null)
                        {
                            publishChild.AppMarketplaceItemSSIN = marketplaceItem.SSIN;
                            publishChild.ItemCode = marketplaceItem.Code;
                            publishChild.AppMarketplaceItemId = marketplaceItem.Id;
                            itemSSIN = marketplaceItem.SSIN;
                        }
                        publishChild.ItemsListFK = null;
                        
                        if (publishChild.Id == 0)
                        {
                            publishChild = await _appMarketplaceItemsListDetailRepository.InsertAsync(publishChild);
                            publishedSSINs.Add(itemSSIN);
                        }
                    }

                }
                await CurrentUnitOfWork.SaveChangesAsync();
                if (input.SyncProductList && await ListMembershipDiffers(itemsList.Id, publishItemsList.Id))
                    throw new UserFriendlyException("Some products could not be synchronized. Check that every product is available in the marketplace and try again.");
            }
            //send notification to the users
            //await _appNotifier.SharedProduct(tenant);

        }
        //MMT-2
        [AbpAuthorize(AppPermissions.Pages_AppItemsLists_Publish)]
        public async Task UnPublish(EntityDto<long> input)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                var list = await _appItemsListRepository.GetAll()
                    .FirstOrDefaultAsync(x => x.Id == input.Id && x.TenantId == AbpSession.TenantId);
                if (list == null)
                    throw new UserFriendlyException("Item list not found.");
                if (await IsUsedByOtherCustomers(list.SSIN))
                    throw new UserFriendlyException("This list is used by other customers. Discontinue it instead.");

                await RemovePublishedList(list);
                list.SharingLevel = 0;
            }
        }
        //public async Task<List<LookupLabelDto>> SearchForDropDown(string search, ItemsListFilterTypesEnum filterType )
        //{
        //    using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
        //    {
        //        var results = await _appItemsListRepository.GetAll()
        //                                        .Include(x=>x.ItemSharingFkList)
        //                                        .WhereIf(!string.IsNullOrWhiteSpace(search),x => x.Code.Contains(search) || x.Name.Contains(search))
        //                                        .Where(x=>(
        //                                            (filterType == ItemsListFilterTypesEnum.MyItemsList && x.TenantId == AbpSession.TenantId && x.SharingLevel == 0)
        //                                            || 
        //                                            (filterType == ItemsListFilterTypesEnum.Public && x.SharingLevel == 1)
        //                                            || 
        //                                            (filterType == ItemsListFilterTypesEnum.SharedWithMe && x.TenantId != AbpSession.TenantId && x.SharingLevel == 2 && x.ItemSharingFkList.Count(c => c.SharedUserId == AbpSession.UserId) > 0)
        //                                        ))
        //                                        .Select(g => new LookupLabelDto() { Value = g.Id, Label = g.Name, Code = g.Code })
        //                                        .ToListAsync();
        //        return results;
        //    }
        //}
        //I45
        [AbpAuthorize(AppPermissions.Pages_AppItemsLists_Create)]
        public async Task<int> CopyItemsFromItemList(long appItemListId)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                int retutnval = 0;
                var itmList = await _appMarketplaceItemListRepository.GetAll().Where(z => z.Id == appItemListId).Include(z => z.AppItemsListDetails).FirstOrDefaultAsync();
                if (itmList == null || itmList.EntityObjectStatusCode == "DISCONTINUED")
                    return retutnval;
                else
                {
                    var localItemsList = await _appItemsListRepository.GetAll()
                        .Include(x => x.AppItemsListDetails)
                        .Where(x => x.TenantId == AbpSession.TenantId && x.SSIN == itmList.SSIN && x.SharingLevel == 0)
                        .FirstOrDefaultAsync();

                    if (localItemsList == null)
                    {
                        var localListInput = ObjectMapper.Map<CreateOrEditAppItemsListDto>(itmList);
                        localListInput.Id = 0;
                        localListInput.SharingLevel = 0;
                        localListInput.Users = new List<UserInfoDto>();
                        var createdList = await DoCreateOrEdit(localListInput);
                        if (createdList?.AppItemsList?.Id is long createdListId && createdListId > 0)
                            localItemsList = await _appItemsListRepository.GetAll()
                                .Include(x => x.AppItemsListDetails)
                                .FirstOrDefaultAsync(x => x.Id == createdListId && x.TenantId == AbpSession.TenantId);
                    }

                    if (localItemsList == null)
                        return retutnval;

                    var linkedItemIds = new HashSet<long>(localItemsList.AppItemsListDetails?.Select(x => x.ItemId) ?? Enumerable.Empty<long>());

                    //I49[Start]
                    string accountSrcSSIN = "";
                    string accountDestSSIN = "";
                    string accDescMarketplaceRoles = "";
                    string accSrcMarketplaceRoles = "";
                    string priceLevel = "";
                    var currentTenant = await _appMarketplaceAccountsRepository.GetAll().Include(z=>z.EntityExtraData)
                        .Where(z => z.TenantOwner == AbpSession.TenantId && z.IsProfileData == true && z.ParentId == null && z.SharingLevel==1).FirstOrDefaultAsync();
                    if (currentTenant!=null)
                    {
                        accountDestSSIN = currentTenant.SSIN;
                        var rolesEx = currentTenant.EntityExtraData.Where(z => z.AttributeId == 610).FirstOrDefault();
                        if (rolesEx != null) 
                        {
                            accDescMarketplaceRoles = rolesEx.AttributeValue;
                        }
                    }
                    var sourceTenant = await _appMarketplaceAccountsRepository.GetAll().Include(z => z.EntityExtraData)
                        .Where(z => z.TenantOwner == itmList.TenantOwner && z.IsProfileData == true && z.ParentId == null && z.SharingLevel == 1).FirstOrDefaultAsync();
                    if (sourceTenant != null)
                    {
                        accountSrcSSIN = sourceTenant.SSIN;
                        var rolesEx = sourceTenant.EntityExtraData.Where(z => z.AttributeId == 610).FirstOrDefault();
                        if (rolesEx != null)
                        {
                            accSrcMarketplaceRoles = rolesEx.AttributeValue;
                        }
                    }
                    if (!string.IsNullOrEmpty(accountDestSSIN) && !string.IsNullOrEmpty(accountSrcSSIN))
                    {
                        if (accSrcMarketplaceRoles.ToUpper().Contains(ContactRoleEnum.Seller.ToString().ToUpper()))
                        {
                            if (accDescMarketplaceRoles.ToUpper().Contains(ContactRoleEnum.Buyer.ToString().ToUpper()))
                            {
                                var relationshipSellBuy = await _appContactRelationshipInfoRepository.GetAll()
                                .Where(z => (z.RequesterContactSSIN == accountSrcSSIN &&
                                z.RecipientContactSSIN == accountDestSSIN &&
                                z.RequesterMarketplaceRole == ContactRoleEnum.Seller.ToString() &&
                                z.RecipientMarketplaceRole == ContactRoleEnum.Buyer.ToString()) ||
                                (z.RecipientContactSSIN == accountSrcSSIN &&
                                z.RequesterContactSSIN == accountDestSSIN &&
                                z.RecipientMarketplaceRole == ContactRoleEnum.Seller.ToString() &&
                                z.RequesterMarketplaceRole == ContactRoleEnum.Buyer.ToString())
                                ).Include(z => z.EntityExtraData).FirstOrDefaultAsync();
                                if (relationshipSellBuy != null)
                                {
                                    var priceLevelExtradata = relationshipSellBuy.EntityExtraData.Where(z => z.AttributeId == 908).FirstOrDefault();
                                    if (priceLevelExtradata != null && !string.IsNullOrEmpty(priceLevelExtradata.AttributeValue))
                                        priceLevel = priceLevelExtradata.AttributeValue;
                                }
                            }
                            else
                            {
                                if (accDescMarketplaceRoles.Replace(" ","").ToUpper().Contains(ContactRoleEnum.BuyingOffice.ToString().ToUpper()))
                                {
                                    var relationshipSellBuy = await _appContactRelationshipInfoRepository.GetAll()
                                    .Where(z => (z.RequesterContactSSIN == accountSrcSSIN &&
                                    z.RecipientContactSSIN == accountDestSSIN &&
                                    z.RequesterMarketplaceRole == ContactRoleEnum.Seller.ToString() &&
                                    z.RecipientMarketplaceRole == ContactRoleEnum.BuyingOffice.ToString()) ||
                                    (z.RecipientContactSSIN == accountSrcSSIN &&
                                    z.RequesterContactSSIN == accountDestSSIN &&
                                    z.RecipientMarketplaceRole == ContactRoleEnum.Seller.ToString() &&
                                    z.RequesterMarketplaceRole == ContactRoleEnum.BuyingOffice.ToString())
                                    ).Include(z => z.EntityExtraData).FirstOrDefaultAsync();
                                    if (relationshipSellBuy != null)
                                    {
                                        var priceLevelExtradata = relationshipSellBuy.EntityExtraData.Where(z => z.AttributeId == 908).FirstOrDefault();
                                        if (priceLevelExtradata != null && !string.IsNullOrEmpty(priceLevelExtradata.AttributeValue))
                                            priceLevel = priceLevelExtradata.AttributeValue;
                                    }
                                }
                            }
                        }
                    }
                    //I49[End]
                    if (itmList.AppItemsListDetails != null && itmList.AppItemsListDetails.Count > 0)
                    {
                        foreach (var det in itmList.AppItemsListDetails)
                        {
                            var itemExist = await _appItemRepository.GetAll().Where(z => z.SSIN == det.AppMarketplaceItemSSIN && z.TenantId == AbpSession.TenantId).FirstOrDefaultAsync();
                            if (itemExist != null)
                            {
                                await AddLocalListItemAndVariations(localItemsList.Id, localItemsList.Code, itemExist, linkedItemIds);
                                continue;
                            }

                            AppMarketplaceItems.AppMarketplaceItems marketItem = await _appMarketplaceItem.GetAll()
                                .Include(z => z.EntityAttachments).ThenInclude(z => z.AttachmentFk)
                                .Include(z => z.EntityCategories)
                                .Include(z => z.EntityClassifications)
                                .Include(z => z.EntityExtraData)
                                .Include(z => z.ItemPricesFkList)
                                .Include(z => z.ItemSizeScaleHeadersFkList).ThenInclude(z => z.AppItemSizeScalesDetails)
                                .Where(z => z.SSIN == det.AppMarketplaceItemSSIN)
                                .Include(z => z.ParentFkList).ThenInclude(z => z.EntityAttachments).ThenInclude(z => z.AttachmentFk)
                                .Include(z => z.ParentFkList).ThenInclude(z => z.EntityExtraData).FirstOrDefaultAsync();

                            if (marketItem != null && marketItem.ParentId == null)
                            {
                                var item = ObjectMapper.Map<AppItem>(marketItem);
                                CreateOrEditAppItemDto itemC = ObjectMapper.Map<CreateOrEditAppItemDto>(item);
                                itemC.Id = 0;
                                itemC.ListingItemId = null;
                                foreach (var prc in itemC.AppItemPriceInfos)
                                {
                                    prc.Id = 0;
                                    if(prc.BuyerSSIN== accountDestSSIN)
                                        prc.SellerSSIN= accountSrcSSIN;
                                }
                                var toDeletePrices = itemC.AppItemPriceInfos.Where(z => z.Code != "MSRP").ToList();
                                if (toDeletePrices != null && toDeletePrices.Count > 0)
                                {
                                    var customPrice = toDeletePrices.Where(z => z.BuyerSSIN == accountDestSSIN).FirstOrDefault();
                                    if (customPrice != null)
                                    {
                                        foreach (var price in toDeletePrices)
                                        {
                                            if (price.BuyerSSIN != accountDestSSIN
                                                && price.Code != "MSRP")
                                            {
                                                itemC.AppItemPriceInfos.Remove(price);
                                            }
                                        }

                                    }
                                    else
                                    {
                                        if (!string.IsNullOrEmpty(priceLevel))
                                        {
                                            foreach (var price in toDeletePrices)
                                            {
                                                if (price.Code != priceLevel
                                                    && price.Code != "MSRP")
                                                {
                                                    itemC.AppItemPriceInfos.Remove(price);
                                                }
                                            }
                                        }
                                        else {
                                            foreach (var price in toDeletePrices)
                                            {
                                                if (price.Code != "MSRP")
                                                {
                                                    itemC.AppItemPriceInfos.Remove(price);
                                                }
                                            }
                                        }
                                    }
                                }

                                foreach (var scale in itemC.AppItemSizesScaleInfo)
                                {
                                    scale.Id = 0;
                                    foreach (var size in scale.AppSizeScalesDetails)
                                    {
                                        size.Id = 0;
                                    }
                                }
                                //code
                                string nextCode = "";
                                bool llNewCodeFound = false;
                                while (!llNewCodeFound)
                                {
                                    nextCode = await _appItemsAppService.GenerateProductCode(int.Parse(marketItem.EntityObjectTypeId.ToString()), true, AbpSession.TenantId);
                                    if (!string.IsNullOrEmpty(nextCode))
                                    {
                                        var appItemExist = await _appItemRepository.GetAll().Where(r => r.Code == nextCode && r.ItemType == 0 && r.TenantId == AbpSession.TenantId).FirstOrDefaultAsync();
                                        if (appItemExist != null)
                                        {
                                            continue;
                                        }
                                        else
                                        {
                                            llNewCodeFound = true;
                                        }
                                    }
                                    else
                                    {
                                        llNewCodeFound = true;
                                    }

                                }
                                if (!llNewCodeFound || string.IsNullOrEmpty(nextCode))
                                    nextCode = marketItem.Code;
                                itemC.Code = nextCode;

                                IList<VariationItemDto> variationListOrg = ObjectMapper.Map<IList<VariationItemDto>>(marketItem.ParentFkList);
                                foreach (var vari in variationListOrg)
                                    vari.Id = 0;
                                var identifier = await GetProductTypeIdentifier(int.Parse(marketItem.EntityObjectTypeId.ToString()), AbpSession.TenantId);
                                if (identifier == null)
                                {
                                    var orgItem = await _appItemRepository.GetAll().Where(z => z.SSIN == marketItem.SSIN && z.TenantId == z.TenantOwner).FirstOrDefaultAsync();
                                    identifier = orgItem.SycIdentifierId;
                                }
                                var variationList = await _appItemsAppService.GetVariationsCodes(long.Parse(identifier.ToString()), nextCode, variationListOrg, marketItem.EntityObjectTypeId, AbpSession.TenantId);
                                itemC.SycIdentifierId = identifier;

                                foreach (var parentAttach in itemC.EntityAttachments)
                                {
                                    parentAttach.Id = 0;
                                    MoveFile(parentAttach.FileName,-1, AbpSession.TenantId);
                                }
                                foreach (var ext in itemC.EntityExtraData)
                                {
                                    ext.Id = 0;
                                    ext.EntityId = 0;
                                }
                                //code
                                foreach (var vari in itemC.VariationItems)
                                {
                                    //var listItem = itmList.AppItemsListDetails.FirstOrDefault(z => z.AppMarketplaceItemSSIN == vari.SSIN);
                                    //if (listItem == null)
                                    //    itemC.VariationItems.Remove(vari);

                                    var orgVari = variationList.FirstOrDefault(z => z.SSIN == vari.SSIN);

                                    if (orgVari != null)
                                        vari.Code = orgVari.Code;
                                    vari.ListingItemId = null;
                                    vari.Id = 0;
                                    vari.ParentId = 0;
                                    foreach (var att in vari.EntityAttachments)
                                    {
                                        att.Id = 0;
                                        MoveFile(att.FileName, -1, AbpSession.TenantId);
                                    }
                                    foreach (var ext in vari.EntityExtraData)
                                    {
                                        ext.Id = 0;
                                        ext.EntityId = 0;
                                    }
                                    //I49[Start]
                                    /*foreach (var prc in vari.AppItemPriceInfos)
                                    {
                                        prc.Id = 0;
                                    }*/
                                    foreach (var prc in vari.AppItemPriceInfos)
                                    {
                                        prc.Id = 0;
                                        if (prc.BuyerSSIN == accountDestSSIN)
                                            prc.SellerSSIN = accountSrcSSIN;
                                    }
                                    toDeletePrices = vari.AppItemPriceInfos.Where(z => z.Code != "MSRP").ToList();
                                    if (toDeletePrices != null && toDeletePrices.Count > 0)
                                    {
                                        var customPrice = toDeletePrices.Where(z => z.BuyerSSIN == accountDestSSIN).FirstOrDefault();
                                        if (customPrice != null)
                                        {
                                            foreach (var price in toDeletePrices)
                                            {
                                                if (price.BuyerSSIN != accountDestSSIN
                                                    && price.Code != "MSRP")
                                                {
                                                    vari.AppItemPriceInfos.Remove(price);
                                                }
                                            }

                                        }
                                        else
                                        {
                                            if (!string.IsNullOrEmpty(priceLevel))
                                            {
                                                foreach (var price in toDeletePrices)
                                                {
                                                    if (price.Code != priceLevel
                                                        && price.Code != "MSRP")
                                                    {
                                                        vari.AppItemPriceInfos.Remove(price);
                                                    }
                                                }
                                            }
                                            foreach (var price in toDeletePrices)
                                            {
                                                if (price.Code != priceLevel
                                                    && price.Code != "MSRP")
                                                {
                                                    vari.AppItemPriceInfos.Remove(price);
                                                }
                                            }
                                        }
                                    }
                                    //I49[End]
                                }
                                retutnval++;
                                itemC.NonLookupValues = new List<LookupLabelDto>();
                                var createdId = await _appItemsAppService.CreateOrEdit(itemC);
                                if (createdId > 0)
                                {
                                    var createdItem = await _appItemRepository.GetAll()
                                        .FirstOrDefaultAsync(x => x.Id == createdId && x.TenantId == AbpSession.TenantId);
                                    if (createdItem != null)
                                        await AddLocalListItemAndVariations(localItemsList.Id, localItemsList.Code, createdItem, linkedItemIds);
                                }

                            }
                        }
                    }
                }
                await CurrentUnitOfWork.SaveChangesAsync();
                return retutnval;
            }
        }

        private async Task AddLocalListItemAndVariations(long itemsListId, string itemsListCode, AppItem item, HashSet<long> linkedItemIds)
        {
            var itemWithVariations = await _appItemRepository.GetAll()
                .Include(x => x.ParentFkList)
                .FirstOrDefaultAsync(x => x.Id == item.Id && x.TenantId == AbpSession.TenantId);

            if (itemWithVariations == null)
                return;

            await AddLocalListItemIfMissing(itemsListId, itemsListCode, itemWithVariations, linkedItemIds);
            if (itemWithVariations.ParentId == null && itemWithVariations.ParentFkList != null)
            {
                foreach (var variation in itemWithVariations.ParentFkList)
                    await AddLocalListItemIfMissing(itemsListId, itemsListCode, variation, linkedItemIds);
            }
        }

        private async Task AddLocalListItemIfMissing(long itemsListId, string itemsListCode, AppItem item, HashSet<long> linkedItemIds)
        {
            if (item == null || !linkedItemIds.Add(item.Id))
                return;

            await _appItemsListDetailRepository.InsertAsync(new AppItemsListDetail
            {
                ItemsListId = itemsListId,
                ItemsListCode = itemsListCode,
                ItemId = item.Id,
                ItemCode = item.Code,
                ItemSSIN = item.SSIN,
                State = StateEnum.ToBeAdded.ToString()
            });
        }

        private void MoveFile(string fileName, int? sourceTenantId, int? distinationTenantId)
        {
            if (sourceTenantId == null) sourceTenantId = -1;
            if (distinationTenantId == null) distinationTenantId = -1;

            var tmpPath = _appConfiguration[$"Attachment:PathTemp"] + @"\" + sourceTenantId + @"\" + fileName;
            var pathSource = _appConfiguration[$"Attachment:Path"] + @"\" + sourceTenantId + @"\" + fileName;
            var path = _appConfiguration[$"Attachment:Path"] + @"\" + distinationTenantId + @"\" + fileName;

            if (!System.IO.Directory.Exists(_appConfiguration[$"Attachment:Path"] + @"\" + distinationTenantId))
            {
                System.IO.Directory.CreateDirectory(_appConfiguration[$"Attachment:Path"] + @"\" + distinationTenantId);
            }

            try
            {
                System.IO.File.Copy(tmpPath.Replace(@"\", @"\"), path.Replace(@"\", @"\"), true);
            }
            catch (Exception ex)
            {
                try
                {
                    System.IO.File.Copy(pathSource.Replace(@"\", @"\"), path.Replace(@"\", @"\"), true);
                }
                catch (Exception ex1)
                {

                }
            }
        }
        private async Task<long?> GetProductTypeIdentifier(int productTypeId, long? tenantId)
        {
            using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
            {
                bool entityIdentifierFound = false;
                long? returnCode = null;
                if (productTypeId > 0)
                {

                    var productType = await _sycEntityObjectTypesAppService.GetSycEntityObjectTypeForView(productTypeId);
                    if (productType != null)
                    {
                        var identifierId = productType.SycEntityObjectType.SycIdentifierDefinitionId;
                        if (identifierId != null)
                        {
                            returnCode = identifierId;
                            entityIdentifierFound = true;
                        }
                    }
                    if (entityIdentifierFound == false)
                    {
                        //var itemObjectId = await _helper.SystemTables.GetObjectItemId();
                        var sydobject = _sydObjectRepository.FirstOrDefault(x => x.Code == "ITEM");
                        if (sydobject != null)
                        {
                            var identifierId = sydobject.SycDefaultIdentifierId;
                            returnCode = identifierId;
                            entityIdentifierFound = true;
                        }
                    }
                }
                return returnCode;
            }
        }
        //I45
    }
}
