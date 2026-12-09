using Abp.Application.Services.Dto;
using Abp.Authorization;
using Abp.Authorization.Users;
using Abp.Domain.Entities;


//using Abp.Collections.Extensions;
using Abp.Domain.Repositories;
using Abp.Domain.Uow;
using Abp.EntityFrameworkCore.Uow;
using Abp.Linq.Extensions;
using Abp.Web.Api.Modeling;
using DocumentFormat.OpenXml.Bibliography;
using DocumentFormat.OpenXml.Drawing;
using DocumentFormat.OpenXml.Spreadsheet;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Identity.Client;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using NPOI.HPSF;
using onetouch.AccountInfos.Dtos;
using onetouch.Accounts.Dtos;
using onetouch.AppDashboards.Dtos;
using onetouch.AppEntities;
using onetouch.AppEntities.Dtos;
using onetouch.AppFields;
using onetouch.AppFields.Dto;
using onetouch.AppItems.Dtos;
using onetouch.Authorization;
using onetouch.Authorization.Users;
using onetouch.Configuration;
using onetouch.DashboardCustomization;
using onetouch.EntityFrameworkCore;
using onetouch.Globals;
using onetouch.Helpers;
using onetouch.SycIdentifierDefinitions;
using onetouch.SystemObjects;
using Stripe;
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Linq.Dynamic.Core;
using System.Text;
using System.Threading.Tasks;
using static Microsoft.ApplicationInsights.MetricDimensionNames.TelemetryContext;

namespace onetouch.AppDashboards
{
    
    [AbpAuthorize(AppPermissions.Pages_Dashboards)]
    public class AppDashboardAppService : onetouchAppServiceBase, IAppDashboardAppService
    {
        private readonly IRepository<AppEntity, long> _appEntityRepository;
        private readonly IRepository<SydObject, long> _sydObjectRepository;
        private readonly IConfigurationRoot _appConfiguration;
        private readonly IRepository<AppEntitySharings, long> _appEntitySharingRepository;
        private readonly Helper _helper;
        private readonly IAppEntitiesAppService _appEntitiesAppService;
        private readonly SycIdentifierDefinitionsAppService _iAppSycIdentifierDefinitionsService;
        private readonly IAppFieldManagerAppService _iAppFieldManagerAppService;
        private readonly TimeZoneInfoAppService _timeZoneInfoAppService;
        public AppDashboardAppService(IRepository<AppEntity, long> appEntityRepository,
            Helper helper, IRepository<AppEntitySharings, long> appEntitySharingRepository,
            IAppEntitiesAppService appEntitiesAppService,
            IAppConfigurationAccessor appConfigurationAccessor,
            SycIdentifierDefinitionsAppService iAppSycIdentifierDefinitionsService,
            IAppFieldManagerAppService iAppFieldManagerAppService,
            IRepository<SydObject, long> sydObjectRepository,
            TimeZoneInfoAppService timeZoneInfoAppService)
        {
            _timeZoneInfoAppService = timeZoneInfoAppService;
            _sydObjectRepository = sydObjectRepository;
            _appEntityRepository = appEntityRepository;
            _helper = helper;
            _appEntitySharingRepository = appEntitySharingRepository;
            _appEntitiesAppService = appEntitiesAppService;
            _appConfiguration = appConfigurationAccessor.Configuration;
            _iAppSycIdentifierDefinitionsService = iAppSycIdentifierDefinitionsService;
            _iAppFieldManagerAppService = iAppFieldManagerAppService;
        }
        public async Task<PagedResultDto<GetDashboardForViewDto>> GetAll(GetAllDashboardsInput input)
        {
            var dashboardObjectTypeId = input.IsDashboard?
                await _helper.SystemTables.GetEntityObjectTypeDashboard():
                await _helper.SystemTables.GetEntityObjectTypeSpreadsheet();
            var fileCategory = await _helper.SystemTables.GetAttachmentCategoryId("FILE");
            var filteredDashboard = _appEntityRepository.GetAll()
                .Include(x=>x.EntityAttachments).ThenInclude(x=>x.AttachmentFk)
                .WhereIf(!string.IsNullOrEmpty(input.Filter), a =>
                a.Name.ToUpper().Contains(input.Filter.ToUpper()))
                .Where(s => s.EntityObjectTypeId == dashboardObjectTypeId &&
                s.TenantId == AbpSession.TenantId)
                .WhereIf(input.SharingLevel== DashboardFilterType.All, s=>s.CreatorUserId == AbpSession.UserId ||
                _appEntitySharingRepository.GetAll().Count(z => z.EntityId == s.Id && z.SharedUserId == null) > 0 ||
                _appEntitySharingRepository.GetAll()
                .Count(z => z.EntityId == s.Id && z.SharedUserId == AbpSession.UserId) > 0)
                .WhereIf(input.SharingLevel == DashboardFilterType.MyDashboards, s => s.CreatorUserId == AbpSession.UserId)
                .WhereIf(input.SharingLevel == DashboardFilterType.SharedWithMe, s => s.CreatorUserId != AbpSession.UserId &&
                (_appEntitySharingRepository.GetAll().Count(z => z.EntityId == s.Id && z.SharedUserId == null) > 0 ||
                _appEntitySharingRepository.GetAll()
                .Count(z => z.EntityId == s.Id && z.SharedUserId == AbpSession.UserId) > 0));

            var pagedAndFilteredDashboards = filteredDashboard
                    .OrderBy(input.Sorting ?? "name asc")
                    .PageBy(input);
            var _dashboards = from o in pagedAndFilteredDashboards
                              select new GetDashboardForViewDto
                              {
                                  CreatorUserId = long.Parse(o.CreatorUserId.ToString()),
                                  Id = o.Id,
                                  Title = o.Name,
                                  LastModificationDate = o.LastModificationTime != null ?
                                  DateTime.Parse(o.LastModificationTime.ToString()) :
                                  DateTime.Parse(o.CreationTime.ToString()),
                                  SpreadsheetFilePath =o.EntityAttachments
                                  .FirstOrDefault(z=>z.AttachmentCategoryId== fileCategory)!=null?
                                  _appConfiguration[$"Attachment:Path"] + @"\"
+ AbpSession.TenantId.ToString() + @"\" + o.EntityAttachments
                                  .FirstOrDefault(z => z.AttachmentCategoryId == fileCategory).AttachmentFk.Attachment:"",
                                  IsTheOwner = o.CreatorUserId == AbpSession.UserId,
                                  
                              };

            var dashboardsList = await _dashboards.ToListAsync();
            if (dashboardsList != null && dashboardsList.Count > 0)
            {

                var users =await UserManager.Users.Where(x => x.TenantId == AbpSession.TenantId).ToListAsync();
                    //await _appUserRepository.GetAll()
                    //.Where(z => z.TenantId == AbpSession.TenantId).ToListAsync();

                foreach (var dashboard in dashboardsList)
                {
                    

                    var userCreator = await UserManager.GetUserByIdAsync(dashboard.CreatorUserId);
                    if (userCreator != null)
                    {
                        dashboard.CreatorUserName = userCreator.FullName;
                        using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
                        {
                            var userInfo = await _appEntitiesAppService.GetUserInformation(dashboard.CreatorUserId);
                            if (userInfo != null)
                                dashboard.OwnerUserImg = userInfo.UserImage;
                        }
                    }
                    if (!string.IsNullOrEmpty(dashboard.SpreadsheetFilePath) &&
                        System.IO.File.Exists(dashboard.SpreadsheetFilePath))
                    {
                        var json = await System.IO.File.ReadAllTextAsync(dashboard.SpreadsheetFilePath);

                        dashboard.Spreadsheet= JObject.Parse(json);
                    }
                    var sharing  = await _appEntitySharingRepository.GetAll()
                .Where(z => z.EntityId == dashboard.Id &&
                z.SharedUserId == AbpSession.UserId).FirstOrDefaultAsync();
                    if (sharing != null)
                    {
                        dashboard.IsDefault = sharing.IsDefault;
                        dashboard.IsFavorite = sharing.IsFavorite;
                        if (sharing.LastViewDate.Date != (new DateTime(1,1,1)).Date)
                        dashboard.LastViewDate = sharing.LastViewDate;
                    }

                    //Timezone Conversion[start]
                    if (input.TimeZoneValue != null)
                    {
                        var currentTimeZone = TimeZone.CurrentTimeZone.StandardName.ToString();
                        if (dashboard.LastModificationDate != null)
                        {
                            
                            var utcValue = _timeZoneInfoAppService
                                .GetUTCDatetimeValue(DateTime.Parse(dashboard.LastModificationDate.ToString()), currentTimeZone);
                            dashboard.LastModificationDate = _timeZoneInfoAppService.GetDatetimeValueFromUTC(utcValue, input.TimeZoneValue);
                        }
                        if (dashboard.LastViewDate!=null)
                        {
                            var utcValueView = _timeZoneInfoAppService
                                .GetUTCDatetimeValue(DateTime.Parse(dashboard.LastViewDate.ToString()), currentTimeZone);
                            dashboard.LastViewDate = _timeZoneInfoAppService.GetDatetimeValueFromUTC(utcValueView, input.TimeZoneValue);
                        }
                    }
                    //Timezone {End}


                    dashboard.SharedWithUsers = new List<onetouch.AppEntities.Dtos.UserInformationDto>();
                    var entitySharingAll = await _appEntitySharingRepository.GetAll()
                        .Where(z => z.EntityId == dashboard.Id && z.SharedUserId == null).FirstOrDefaultAsync();
                    if (entitySharingAll != null)// && entitySharingList.Count > 0)
                    {

                        //if (entitySharingList.Count == 1 &&
                        //    entitySharingList.FirstOrDefault().SharedUserId == null)
                        {
                            dashboard.SharingLevel = 1;
                            if (entitySharingAll.CanEdit == true)
                            {
                                dashboard.IsEditable = true;
                            }
                            foreach (var user in users)
                            {
                                if (user.Id == AbpSession.UserId)
                                {
                                    continue;
                                }
                                using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
                                {
                                    var userInfo = await _appEntitiesAppService.GetUserInformation(user.Id);
                                    if (userInfo != null)
                                    {
                                        if (string.IsNullOrEmpty(userInfo.UserName))
                                            userInfo.UserName = user.FullName;
                                        dashboard.SharedWithUsers.
                                     Add(userInfo);
                                    }
                                    else
                                    {
                                        UserInformationDto userInf = new UserInformationDto();
                                        userInf.UserName = user.FullName;
                                        dashboard.SharedWithUsers.
                                     Add(userInf);
                                    }
                                }

                            }
                        }
                    }
                    else
                    {
                        var entitySharingList = await _appEntitySharingRepository.GetAll().Include(z=>z.UserFk)
                        .Where(z => z.EntityId == dashboard.Id && z.SharedUserId != null).ToListAsync();
                        if (entitySharingList.Count == 1 &&
                        entitySharingList.FirstOrDefault().SharedUserId == dashboard.CreatorUserId)
                        {
                            dashboard.SharingLevel = 4;
                        }
                        else
                        {
                            dashboard.SharingLevel = 2;
                            foreach (var user in entitySharingList)
                            {
                                if (user.SharedUserId == AbpSession.UserId)
                                {
                                    if (user.CanEdit == true)
                                    {
                                        dashboard.IsEditable = true;
                                        continue;
                                    }
                                }

                                if (user.SharedUserId != null)
                                {
                                    using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
                                    {

                                        /*dashboard.SharedWithUsers.
                                        Add(await _appEntitiesAppService.GetUserInformation(long.Parse(user.SharedUserId.ToString())));*/
                                        SharingUserInfo userToSharWith = new SharingUserInfo();
                                        userToSharWith.UserId = user.Id;
                                        var userToSharWithInfo = await _appEntitiesAppService.GetUserInformation(long.Parse(user.SharedUserId.ToString()));
                                        if (userToSharWithInfo != null)
                                        {
                                            userToSharWith.UserImage = userToSharWithInfo.UserImage;
                                            userToSharWith.JobTitle = userToSharWithInfo.JobTitle;
                                            userToSharWith.AccountName = userToSharWithInfo.AccountName;
                                            userToSharWith.AccountId = userToSharWithInfo.AccountId;
                                            userToSharWith.UserName = userToSharWithInfo.UserName;
                                        }
                                        if (string.IsNullOrEmpty(userToSharWith.UserName))
                                        {
                                            userToSharWith.UserName = user.UserFk.FullName;
                                        }
                                        dashboard.SharedWithUsers.Add(userToSharWith);
                                    }
                                }
                            }
                        }
                    }
                    

                }
            }
            var totalCount = await filteredDashboard.CountAsync();

            var x = new PagedResultDto<GetDashboardForViewDto>(
                        totalCount,
                        dashboardsList
                    );

            return x;
        }
        public async Task<GetDashboardForViewDto> GetDashboardForView(long input, bool isdashboard =true)
        {

            GetDashboardForViewDto dashboard = new GetDashboardForViewDto();
            var dashboardObjectTypeId = isdashboard?
                await _helper.SystemTables.GetEntityObjectTypeDashboard():
                await _helper.SystemTables.GetEntityObjectTypeSpreadsheet();
            var fileCategory = await _helper.SystemTables.GetAttachmentCategoryId("FILE");
            var filteredDashboard = _appEntityRepository.GetAll()
                .Include(x => x.EntityAttachments).ThenInclude(x => x.AttachmentFk)
               .Where(s => s.EntityObjectTypeId == dashboardObjectTypeId &&
                s.TenantId == AbpSession.TenantId && s.Id == input);
            var dashboardObj =await filteredDashboard.FirstOrDefaultAsync();
            if (dashboardObj != null)
            {
                var sharingRecord = await _appEntitySharingRepository.GetAll().Include(z => z.EntityFk)
                    .Where(z => z.EntityId == input && (z.SharedUserId == null ||
                    z.SharedUserId == AbpSession.UserId || z.EntityFk.CreatorUserId == AbpSession.UserId)).FirstOrDefaultAsync();
                if (sharingRecord == null)
                    return dashboard;
            }

            var _dashboard = from o in filteredDashboard
                              select new GetDashboardForViewDto
                              {
                                  CreatorUserId = long.Parse(o.CreatorUserId.ToString()),
                                  Id = o.Id,
                                  Title = o.Name,
                                  LastModificationDate = o.LastModificationTime != null ?
                                  DateTime.Parse(o.LastModificationTime.ToString()) :
                                  null,
                                  SpreadsheetFilePath = o.EntityAttachments
                                  .FirstOrDefault(z => z.AttachmentCategoryId == fileCategory) != null ?
                                  _appConfiguration[$"Attachment:Path"] + @"\"
+ AbpSession.TenantId.ToString() + @"\" + o.EntityAttachments
                                  .FirstOrDefault(z => z.AttachmentCategoryId == fileCategory).AttachmentFk.Attachment : "",
                                  IsTheOwner = o.CreatorUserId == AbpSession.UserId,

                              };

            dashboard = await _dashboard.FirstOrDefaultAsync();
            if (dashboard != null)
            {

                var users = await UserManager.Users.Where(x => x.TenantId == AbpSession.TenantId).ToListAsync();
                
                //foreach (var dashboard in dashboardsList)
                {
                    var userCreator = await UserManager.GetUserByIdAsync(dashboard.CreatorUserId);
                    if (userCreator != null)
                        dashboard.CreatorUserName = userCreator.FullName;

                    if (!string.IsNullOrEmpty(dashboard.SpreadsheetFilePath) &&
                        System.IO.File.Exists(dashboard.SpreadsheetFilePath))
                    {
                        var json = await System.IO.File.ReadAllTextAsync(dashboard.SpreadsheetFilePath);

                        dashboard.Spreadsheet = JObject.Parse(json);
                    }
                    var sharing = await _appEntitySharingRepository.GetAll()
                .Where(z => z.EntityId == dashboard.Id &&
                z.SharedUserId == AbpSession.UserId).FirstOrDefaultAsync();
                    if (sharing != null)
                        dashboard.LastViewDate = sharing.LastViewDate;

                    //var entitySharingList = await _appEntitySharingRepository.GetAll()
                    //    .Where(z => z.EntityId == dashboard.Id).ToListAsync();
                    //if (entitySharingList != null && entitySharingList.Count > 0)
                    //{
                    //    dashboard.SharedWithUsers = new List<onetouch.AppEntities.Dtos.UserInformationDto>();
                    //    if (entitySharingList.Count == 1 &&
                    //        entitySharingList.FirstOrDefault().SharedUserId == null)
                    //    {
                    //        dashboard.SharingLevel = 1;
                    //        if (entitySharingList.FirstOrDefault().CanEdit == true)
                    //        {
                    //            dashboard.IsEditable = true;
                    //        }
                    //        foreach (var user in users)
                    //        {
                    //            if (user.Id == AbpSession.UserId)
                    //            {
                    //                continue;
                    //            }
                    //            dashboard.SharedWithUsers.
                    //                     Add(await _appEntitiesAppService.GetUserInformation(user.Id));

                    //        }
                    //    }
                    //    else
                    //    {
                    //        if (entitySharingList.Count == 1 &&
                    //       entitySharingList.FirstOrDefault().SharedUserId == dashboard.CreatorUserId)
                    //        {
                    //            dashboard.SharingLevel = 4;
                    //        }
                    //        else
                    //        {
                    //            dashboard.SharingLevel = 2;
                    //            foreach (var user in entitySharingList)
                    //            {
                    //                if (user.SharedUserId == AbpSession.UserId)
                    //                {
                    //                    if (user.CanEdit == true)
                    //                    {
                    //                        dashboard.IsEditable = true;
                    //                        continue;
                    //                    }
                    //                }

                    //                if (user.SharedUserId != null)
                    //                {
                    //                    dashboard.SharedWithUsers.
                    //                        Add(await _appEntitiesAppService.GetUserInformation(long.Parse(user.SharedUserId.ToString())));
                    //                }
                    //            }
                    //        }
                    //    }
                    //}
                    dashboard.SharedWithUsers = new List<onetouch.AppEntities.Dtos.UserInformationDto>();
                    var entitySharingAll = await _appEntitySharingRepository.GetAll()
                        .Where(z => z.EntityId == dashboard.Id && z.SharedUserId == null).FirstOrDefaultAsync();
                    if (entitySharingAll != null)// && entitySharingList.Count > 0)
                    {

                        //if (entitySharingList.Count == 1 &&
                        //    entitySharingList.FirstOrDefault().SharedUserId == null)
                        {
                            dashboard.SharingLevel = 1;
                            if (entitySharingAll.CanEdit == true)
                            {
                                dashboard.IsEditable = true;
                            }
                            foreach (var user in users)
                            {
                                if (user.Id == AbpSession.UserId)
                                {
                                    continue;
                                }
                                using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
                                {
                                    dashboard.SharedWithUsers.
                                         Add(await _appEntitiesAppService.GetUserInformation(user.Id));
                                }

                            }
                        }
                    }
                    else
                    {
                        var entitySharingList = await _appEntitySharingRepository.GetAll()
                        .Where(z => z.EntityId == dashboard.Id && z.SharedUserId != null).ToListAsync();
                        if (entitySharingList.Count == 1 &&
                        entitySharingList.FirstOrDefault().SharedUserId == dashboard.CreatorUserId)
                        {
                            dashboard.SharingLevel = 4;
                        }
                        else
                        {
                            dashboard.SharingLevel = 2;
                            foreach (var user in entitySharingList)
                            {
                                if (user.SharedUserId == AbpSession.UserId)
                                {
                                    if (user.CanEdit == true)
                                    {
                                        dashboard.IsEditable = true;
                                        continue;
                                    }
                                }

                                if (user.SharedUserId != null)
                                {
                                    using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
                                    {
                                        dashboard.SharedWithUsers.
                                        Add(await _appEntitiesAppService.GetUserInformation(long.Parse(user.SharedUserId.ToString())));
                                    }
                                }
                            }
                        }
                    }
                }
            }



            return dashboard;
        }
        public async Task SetDashboardAsFavorite(long dashboardID) 
        {
            var dashboardObjectTypeId = await _helper.SystemTables.GetEntityObjectTypeDashboard();
            var sharedDashboard = await _appEntitySharingRepository.GetAll()
                .Where(z => z.EntityFk.EntityObjectTypeId == dashboardObjectTypeId
                && z.SharedUserId == AbpSession.UserId &&
                z.EntityId == dashboardID).FirstOrDefaultAsync();
            if (sharedDashboard != null && sharedDashboard.IsFavorite == false)
            {
                sharedDashboard.IsFavorite = true;
                await _appEntitySharingRepository.UpdateAsync(sharedDashboard);
            }
            await CurrentUnitOfWork.SaveChangesAsync();
        }
        public async Task RemoveFromFavoriteDashboards(List<long> dashboardIdsList)
        {
            var dashboardObjectTypeId = await _helper.SystemTables.GetEntityObjectTypeDashboard();
            if (dashboardIdsList != null && dashboardIdsList.Count > 0)
            {
                foreach (var dashboardID in dashboardIdsList)
                {
                    var sharedDashboard = await _appEntitySharingRepository.GetAll()
                        .Where(z => z.EntityFk.EntityObjectTypeId == dashboardObjectTypeId
                        && z.SharedUserId == AbpSession.UserId &&
                        z.EntityId == dashboardID).FirstOrDefaultAsync();
                    if (sharedDashboard != null && sharedDashboard.IsFavorite == true)
                    {
                        sharedDashboard.IsFavorite = false;
                        await _appEntitySharingRepository.UpdateAsync(sharedDashboard);
                    }
                }
                await CurrentUnitOfWork.SaveChangesAsync();
            }
        }
        public async Task<PagedResultDto<GetAllFavoriteDashboardsOutputDto>> GetAllFavoriteDashboards(PagedAndSortedResultRequestDto input)
        {

            var dashboardObjectTypeId = await _helper.SystemTables.GetEntityObjectTypeDashboard();
            var favoriteDashboards = _appEntitySharingRepository.GetAll().Include(z => z.EntityFk)
               .Where(z => z.EntityFk.EntityObjectTypeId == dashboardObjectTypeId
               && z.SharedUserId == AbpSession.UserId &&
               z.IsFavorite == true);
            var pagedAndFilteredDashboards = favoriteDashboards
                    .OrderBy(input.Sorting ?? "id asc")
                    .PageBy(input);
            var _dashboards = from o in pagedAndFilteredDashboards
                              select new GetAllFavoriteDashboardsOutputDto
                              {
                                  Id = o.EntityId,
                                  Title = o.EntityFk.Name

                              };
            var dashboardsList =await _dashboards.ToListAsync();
            var totalCount = await favoriteDashboards.CountAsync();

            var x = new PagedResultDto<GetAllFavoriteDashboardsOutputDto>(
                        totalCount,
                        dashboardsList
                    );

            return x;
        }
        public async Task<GetDashboardForViewDto> GetDefaultDashboard()
        {
            var dashboardObjectTypeId = await _helper.SystemTables.GetEntityObjectTypeDashboard();
            var defaultDashboard = await _appEntitySharingRepository.GetAll()
                .Where(z => z.EntityFk.EntityObjectTypeId == dashboardObjectTypeId
                && z.SharedUserId == AbpSession.UserId &&
                z.IsDefault == true).FirstOrDefaultAsync();
            if (defaultDashboard != null)
            { 
                return await GetDashboardForView(defaultDashboard.EntityId);
            }
            else
            {
                var firstDashboard = await _appEntitySharingRepository.GetAll()
                .Where(z => z.EntityFk.EntityObjectTypeId == dashboardObjectTypeId
                && z.SharedUserId == AbpSession.UserId).FirstOrDefaultAsync();
                if (firstDashboard != null)
                {
                    firstDashboard.IsDefault = true;
                    await _appEntitySharingRepository.UpdateAsync(firstDashboard);
                    await CurrentUnitOfWork.SaveChangesAsync();
                    return await GetDashboardForView(firstDashboard.EntityId);
                }
            }
            return null;
        }
        public async Task MarkDashboardAsDefault(long dashboardID)
        {
            var dashboardObjectTypeId = await _helper.SystemTables.GetEntityObjectTypeDashboard();
            var defaultDashboard = await _appEntitySharingRepository.GetAll()
                .Where(z=>z.EntityFk.EntityObjectTypeId == dashboardObjectTypeId
                && z.SharedUserId== AbpSession.UserId &&
                z.IsDefault==true).FirstOrDefaultAsync();
            if (defaultDashboard != null && defaultDashboard.Id != dashboardID)
            {
                defaultDashboard.IsDefault = false;
                _appEntitySharingRepository.UpdateAsync(defaultDashboard);
            }
            var newDefaultDashboard = await _appEntitySharingRepository.GetAll()
                .Where(z => z.EntityFk.EntityObjectTypeId == dashboardObjectTypeId
                && z.SharedUserId == AbpSession.UserId &&
                z.EntityId == dashboardID).FirstOrDefaultAsync();
            if (newDefaultDashboard != null)
            {
                if (newDefaultDashboard.IsDefault == false)
                {
                    newDefaultDashboard.IsDefault = true;
                    await _appEntitySharingRepository.UpdateAsync(newDefaultDashboard);
                }

            }
            else
            {
                var dashboardObj = await _appEntityRepository.GetAll()
                   .Where(z => z.EntityObjectTypeId == dashboardObjectTypeId
                     && z.Id == dashboardID).FirstOrDefaultAsync();
                if (dashboardObj != null)
                {
                    var sharing = new AppEntitySharings();
                    sharing.SharedTenantId = AbpSession.TenantId;
                    sharing.EntityId = dashboardID;
                    sharing.SharedUserId = AbpSession.UserId;
                    sharing.CanEdit = (dashboardObj != null 
                        && dashboardObj.CreatorUserId == AbpSession.UserId);

                    sharing.EntityCode = dashboardObj.Code;
                    sharing.EntityObjectTypeCode = dashboardObj.EntityObjectTypeCode;
                    var tenantObj = await TenantManager.GetByIdAsync(int.Parse(AbpSession.TenantId.ToString()));
                    if (tenantObj != null)
                        sharing.SharedTenantName = tenantObj.TenancyName;
                    var userObj = await UserManager.GetUserByIdAsync(long.Parse(AbpSession.UserId.ToString()));
                    if (userObj != null)
                        sharing.SharedUserName = userObj.UserName;
                    sharing.IsDefault = true;
                    await _appEntitySharingRepository.InsertAsync(sharing);
                }
            }
            await CurrentUnitOfWork.SaveChangesAsync();

        }
        [AbpAuthorize(AppPermissions.Pages_Dashboards_CreateOrEdit)]
        public async Task<long> CreateOrEdit(CreateOrEditDashboard input)
        {
            if (input.Id == 0)
            {
                var dashboardObjectId = await _helper.SystemTables.GetObjectDashboardId();
                var dashboardObjectTypeId = input.IsDashboard ?
                    await _helper.SystemTables.GetEntityObjectTypeDashboard():
                    await _helper.SystemTables.GetEntityObjectTypeSpreadsheet();
                string sequance = await _helper.SystemTables.GetNextSequence("DASHBOARD");
                //string sequance = await _iAppSycIdentifierDefinitionsService.GetNextEntityCode("DASHBOARD", AbpSession.TenantId);
                AppEntityDto entity = new AppEntityDto();
                entity.ObjectId = dashboardObjectId;
                entity.Id = input.Id;
                entity.Code = sequance;
                entity.Name = input.Title;
                entity.Notes = input.Description;
                entity.TenantId = AbpSession.TenantId;
                entity.EntityObjectTypeId = dashboardObjectTypeId;
                var entityId = await _appEntitiesAppService.SaveEntity(entity);
                await CurrentUnitOfWork.SaveChangesAsync();

                var sharing = new AppEntitySharings();
                sharing.SharedTenantId = AbpSession.TenantId;
                sharing.EntityId = entityId;
                sharing.SharedUserId = AbpSession.UserId;
                sharing.CanEdit = true;
                sharing.EntityCode = entity.Code;
                sharing.EntityObjectTypeCode = entity.EntityObjectTypeCode;
                var tenantObj = await TenantManager.GetByIdAsync(int.Parse(AbpSession.TenantId.ToString()));
                if (tenantObj != null)
                    sharing.SharedTenantName = tenantObj.TenancyName;
                var userObj = await UserManager.GetUserByIdAsync(long.Parse(AbpSession.UserId.ToString()));
                if (userObj != null)
                    sharing.SharedUserName = userObj.UserName;
                await _appEntitySharingRepository.InsertAsync(sharing);
                await CurrentUnitOfWork.SaveChangesAsync();
                return entityId;
            }
            else
            {
                var dashboardObjectTypeId = input.IsDashboard ?
                    await _helper.SystemTables.GetEntityObjectTypeDashboard() :
                    await _helper.SystemTables.GetEntityObjectTypeSpreadsheet();//await _helper.SystemTables.GetEntityObjectTypeDashboard();
                var dashboardObj = await _appEntityRepository.GetAll()
                    .Include(z=>z.EntityAttachments).ThenInclude(z=>z.AttachmentFk)
                    .Where(z => z.EntityObjectTypeId == dashboardObjectTypeId
                      && z.Id == input.Id).FirstOrDefaultAsync();
                if (dashboardObj != null)
                {
                    AppEntityDto entity = new AppEntityDto();
                    entity = ObjectMapper.Map<AppEntityDto>(dashboardObj);
                    entity.Name = input.Title;
                    entity.Notes = input.Description;
                    var entityId = await _appEntitiesAppService.SaveEntity(entity);
                    await CurrentUnitOfWork.SaveChangesAsync();
                    await UpdateViewDate(entityId);
                }
                return input.Id;
            }
            //return true;



        }
        public async Task<bool> DashboardTitleUsedBefore(string title)
        {
            var dashboardObjectTypeId = await _helper.SystemTables.GetEntityObjectTypeDashboard();
            var dashboardObj = await _appEntityRepository.GetAll()
                .Where(z => z.EntityObjectTypeId == dashboardObjectTypeId
                && z.Name== title && z.TenantId== AbpSession.TenantId).FirstOrDefaultAsync();
            if (dashboardObj != null)
            {
                return true;
            }
            return false;
        }
        public async Task UpdateViewDate(long dashboard)
        {
            
            var sharing = await _appEntitySharingRepository.GetAll().Where(z => z.SharedTenantId == AbpSession.TenantId
            && z.SharedUserId == AbpSession.UserId && z.EntityId == dashboard).FirstOrDefaultAsync();
            if (sharing != null)
            {
                sharing.LastViewDate = DateTime.Now;
                _appEntitySharingRepository.UpdateAsync(sharing);
            }
            else
            {
                var sharingAll = await _appEntitySharingRepository.GetAll().Where(z => z.SharedTenantId == AbpSession.TenantId
            && z.SharedUserId == null 
            && z.EntityId == dashboard).FirstOrDefaultAsync();
                var dashboardObjectTypeId = await _helper.SystemTables.GetEntityObjectTypeDashboard();
                var dashboardObj = await _appEntityRepository.GetAll()
                    .Where(z => z.EntityObjectTypeId == dashboardObjectTypeId
                      && z.Id == dashboard).FirstOrDefaultAsync();
                    
                sharing = new AppEntitySharings();
                sharing.SharedTenantId = AbpSession.TenantId;
                sharing.EntityId = dashboard;
                sharing.SharedUserId = AbpSession.UserId;
                sharing.LastViewDate = DateTime.Now;
                sharing.CanEdit = sharingAll != null ? sharingAll.CanEdit :
                    (dashboardObj != null && dashboardObj.CreatorUserId==AbpSession.UserId);

                sharing.EntityCode = dashboardObj.Code;
                sharing.EntityObjectTypeCode = dashboardObj.EntityObjectTypeCode;
                var tenantObj = await TenantManager.GetByIdAsync(int.Parse(AbpSession.TenantId.ToString()));
                if (tenantObj != null)
                    sharing.SharedTenantName = tenantObj.TenancyName;
                var userObj = await UserManager.GetUserByIdAsync(long.Parse(AbpSession.UserId.ToString()));
                if (userObj != null)
                    sharing.SharedUserName = userObj.UserName;
                await _appEntitySharingRepository.InsertAsync(sharing);
            }
            await CurrentUnitOfWork.SaveChangesAsync();
        }
        [AbpAuthorize(AppPermissions.Pages_Dashboards_Delete)]
        public async Task<bool> DeleteDashboard(long dashboard,bool isDashboard=true)
        {
            var dashboardObjectTypeId =isDashboard?
                await _helper.SystemTables.GetEntityObjectTypeDashboard():
                await _helper.SystemTables.GetEntityObjectTypeSpreadsheet();
            var dashboardObj = await _appEntityRepository.GetAll()
                   .Where(z => z.EntityObjectTypeId == dashboardObjectTypeId
                     && z.Id == dashboard).FirstOrDefaultAsync();
            if (dashboardObj != null)
            {
                if (dashboardObj.CreatorUserId == AbpSession.UserId)
                {
                    await _appEntitySharingRepository.DeleteAsync(z => z.EntityId == dashboard);
                    await _appEntityRepository.DeleteAsync(dashboardObj);
                    await CurrentUnitOfWork.SaveChangesAsync();
                }
                else {
                    throw new Exception(L("DeleteDashboardbyOwner"));
                  
                }
            }
            return true;
        }
        public async Task<List<SharingUserInfo>> GetTenantAllUser(long dashboardId)
        {
            List<SharingUserInfo> returnList = new List<SharingUserInfo>();
            var dashboardObjectTypeId = await _helper.SystemTables.GetEntityObjectTypeDashboard();
            var dashboardObj = await _appEntityRepository.GetAll()
                   .Where(z => z.EntityObjectTypeId == dashboardObjectTypeId
                     && z.Id == dashboardId).FirstOrDefaultAsync();
            if (dashboardObj != null)
            {
                var sharingList = await _appEntitySharingRepository.GetAll()
                .Where(z => z.EntityId == dashboardObj.Id &&
                z.SharedTenantId==AbpSession.TenantId).ToListAsync();
                
                var users = await UserManager.Users.Where(x => x.TenantId == AbpSession.TenantId).ToListAsync();
                foreach (var user in users)
                {

                    SharingUserInfo userToSharWith = new SharingUserInfo();
                    userToSharWith.UserId = user.Id;
                    using (UnitOfWorkManager.Current.DisableFilter(AbpDataFilters.MustHaveTenant, AbpDataFilters.MayHaveTenant))
                    {
                        UserInformationDto userToSharWithInfo = await _appEntitiesAppService.GetUserInformation(user.Id);

                        if (userToSharWithInfo != null)
                        {
                            userToSharWith.UserImage = userToSharWithInfo.UserImage;
                            userToSharWith.JobTitle = userToSharWithInfo.JobTitle;
                            userToSharWith.AccountName = userToSharWithInfo.AccountName;
                            userToSharWith.AccountId = userToSharWithInfo.AccountId;
                            userToSharWith.UserName = userToSharWithInfo.UserName;
                        }
                    }
                    if (string.IsNullOrEmpty(userToSharWith.UserName))
                    {
                        userToSharWith.UserName = user.FullName;
                    }
    
                    if (user.Id== dashboardObj.CreatorUserId)
                    {
                        userToSharWith.IsOwner = true;
                    }
                    if (sharingList != null && sharingList.Count() > 0)
                    {
                        if (//sharingList.Count() == 1 &&
                            sharingList.FirstOrDefault(a=>a.SharedUserId==null)!=null)
                        {
                            var sharedWithAll = sharingList.FirstOrDefault(a => a.SharedUserId == null);
                            if (sharedWithAll != null) 
                            {
                                userToSharWith.CanView = true;
                                userToSharWith.CanEdit= sharedWithAll.CanEdit;

                            }

                        }
                        else {
                            var sharing = sharingList.Where(z => z.SharedUserId == user.Id).FirstOrDefault();
                            if (sharing != null)
                            {
                                userToSharWith.CanView = true;
                                userToSharWith.CanEdit = sharing.CanEdit ;
                            }
                        }
                    }
                    returnList.Add(userToSharWith);
                }

            }
            return returnList;
        }
        [AbpAuthorize(AppPermissions.Pages_Dashboards_Share)]
        public async Task MakeDashboardPrivate(long dashboardId,bool isDashboard=true)
        {
            var dashboardObjectTypeId =isDashboard?
                await _helper.SystemTables.GetEntityObjectTypeDashboard():
                await _helper.SystemTables.GetEntityObjectTypeSpreadsheet();
            var dashboardObj = await _appEntityRepository.GetAll()
                   .Where(z => z.EntityObjectTypeId == dashboardObjectTypeId
                     && z.Id == dashboardId).FirstOrDefaultAsync();
            if (dashboardObj != null)
            {
                var sharingRecordsFound = await _appEntitySharingRepository.GetAll()
                    .Where(z => z.EntityId == dashboardObj.Id &&
                    z.SharedTenantId == AbpSession.TenantId
                    && z.SharedUserId != dashboardObj.CreatorUserId).AnyAsync();
                if (sharingRecordsFound == true)
                    await _appEntitySharingRepository.DeleteAsync(
                        z => z.EntityId == dashboardId && z.SharedTenantId == AbpSession.TenantId
                    && z.SharedUserId != dashboardObj.CreatorUserId);
            }
        }
        
        [AbpAuthorize(AppPermissions.Pages_Dashboards_Share)]
        public async Task ShareDashboard(ShareDashboardInfo ShareDashboardInfo)
        {
            var dashboardObjectTypeId = ShareDashboardInfo.IsDashboard?
                await _helper.SystemTables.GetEntityObjectTypeDashboard():
                await _helper.SystemTables.GetEntityObjectTypeSpreadsheet();
            var dashboardObj = await _appEntityRepository.GetAll()
                   .Where(z => z.EntityObjectTypeId == dashboardObjectTypeId
                     && z.Id == ShareDashboardInfo.DashboardId).FirstOrDefaultAsync();
            if (dashboardObj != null)
            {
                if (ShareDashboardInfo.SharingLevel == 1)
                {
                    var sharingPublic = await _appEntitySharingRepository.GetAll()
                    .Where(z => z.EntityId == dashboardObj.Id &&
                    z.SharedTenantId == AbpSession.TenantId &&
                    z.SharedUserId == null).FirstOrDefaultAsync();
                    if (sharingPublic != null)
                    {
                        if (sharingPublic.CanEdit != ShareDashboardInfo.CanEdit)
                        {
                            sharingPublic.CanEdit = ShareDashboardInfo.CanEdit;
                            await _appEntitySharingRepository.UpdateAsync(sharingPublic);
                            await CurrentUnitOfWork.SaveChangesAsync();
                            var allUsersRecords = await _appEntitySharingRepository.GetAll()
                        .Where(z => z.EntityId == dashboardObj.Id &&
                        z.SharedTenantId == AbpSession.TenantId &&
                        z.SharedUserId != null && z.SharedUserId != dashboardObj.CreatorUserId
                        && z.CanEdit != ShareDashboardInfo.CanEdit).ToListAsync();
                            if (allUsersRecords != null)
                            {
                                foreach (var user in allUsersRecords)
                                {
                                    user.CanEdit = ShareDashboardInfo.CanEdit;
                                    await _appEntitySharingRepository.UpdateAsync(user);
                                }
                                await CurrentUnitOfWork.SaveChangesAsync();
                            }
                        }
                    }
                    else
                    {
                        //await _appEntitySharingRepository
                        //   .DeleteAsync(z=>z.EntityId== dashboardObj.Id && z.SharedUserId!=null);
                        var allUsersRecords = await _appEntitySharingRepository.GetAll()
                       .Where(z => z.EntityId == dashboardObj.Id &&
                       z.SharedTenantId == AbpSession.TenantId &&
                       z.SharedUserId != null && z.SharedUserId != dashboardObj.CreatorUserId
                       && z.CanEdit != ShareDashboardInfo.CanEdit).ToListAsync();
                        if (allUsersRecords != null)
                        {
                            foreach (var user in allUsersRecords)
                            {
                                user.CanEdit = ShareDashboardInfo.CanEdit;
                                await _appEntitySharingRepository.UpdateAsync(user);
                            }
                            await CurrentUnitOfWork.SaveChangesAsync();
                        }
                        await CurrentUnitOfWork.SaveChangesAsync();
                        sharingPublic = new AppEntitySharings();
                        sharingPublic.EntityId = dashboardObj.Id;
                        sharingPublic.EntityCode = dashboardObj.Code;
                        sharingPublic.EntityObjectTypeCode = dashboardObj.EntityObjectTypeCode;
                        sharingPublic.CanEdit = ShareDashboardInfo.CanEdit;
                        sharingPublic.SharedTenantId = AbpSession.TenantId;
                        var tenantObj = await TenantManager.GetByIdAsync(int.Parse(AbpSession.TenantId.ToString()));
                        if (tenantObj != null)
                            sharingPublic.SharedTenantName = tenantObj.TenancyName;

                        sharingPublic.SharedUserId = null;
                        await _appEntitySharingRepository.InsertAsync(sharingPublic);
                        await CurrentUnitOfWork.SaveChangesAsync();
                    }
                }
                else
                {
                    if (ShareDashboardInfo.UsersList != null &&
                        ShareDashboardInfo.UsersList.Count > 0)
                    {
                        //Remove users not found in the incoming list[Start]
                        var allUsersRecords = await _appEntitySharingRepository.GetAll()
                       .Where(z => z.EntityId == dashboardObj.Id &&
                       z.SharedTenantId == AbpSession.TenantId &&
                       z.SharedUserId != null && z.SharedUserId!= dashboardObj.CreatorUserId).ToListAsync();
                        if (allUsersRecords != null && allUsersRecords.Count > 0)
                        {
                            foreach (var sharUser in allUsersRecords)
                            {
                                var usershar = ShareDashboardInfo.UsersList.Where(z => z.UserId == sharUser.SharedUserId).FirstOrDefault();
                                if (usershar == null)
                                {
                                    await _appEntitySharingRepository.DeleteAsync(sharUser);
                                }
                            }
                            await CurrentUnitOfWork.SaveChangesAsync();
                        }
                        //[End]
                        foreach (var user in ShareDashboardInfo.UsersList)
                        {
                            var userRecord = await _appEntitySharingRepository.GetAll()
                       .Where(z => z.EntityId == dashboardObj.Id &&
                       z.SharedTenantId == AbpSession.TenantId &&
                       z.SharedUserId == user.UserId).FirstOrDefaultAsync();
                            if (userRecord != null)
                            {
                                if (userRecord.CanEdit != user.CanEdit)
                                {
                                    userRecord.CanEdit = user.CanEdit;
                                    await _appEntitySharingRepository.UpdateAsync(userRecord);
                                }
                            }
                            else
                            {
                                AppEntitySharings sharingUser = new AppEntitySharings();
                                sharingUser.EntityId = dashboardObj.Id;
                                sharingUser.EntityCode = dashboardObj.Code;
                                sharingUser.EntityObjectTypeCode = dashboardObj.EntityObjectTypeCode;
                                sharingUser.CanEdit = user.CanEdit;
                                sharingUser.SharedTenantId = AbpSession.TenantId;
                                var tenantObj = await TenantManager.GetByIdAsync(int.Parse(AbpSession.TenantId.ToString()));
                                if (tenantObj != null)
                                    sharingUser.SharedTenantName = tenantObj.TenancyName;

                                sharingUser.SharedUserId = user.UserId;
                                var userObj = await UserManager.GetUserByIdAsync(user.UserId); 
                                if (userObj != null)
                                  sharingUser.SharedUserName = userObj.UserName;
                                await _appEntitySharingRepository.InsertAsync(sharingUser);
                            }
                            await CurrentUnitOfWork.SaveChangesAsync();

                        }
                    }
                    else
                    {
                        var allUsersRecords = await _appEntitySharingRepository.GetAll()
                       .Where(z => z.EntityId == dashboardObj.Id &&
                       z.SharedTenantId == AbpSession.TenantId &&
                       z.SharedUserId != null && 
                       z.SharedUserId != dashboardObj.CreatorUserId).ToListAsync();
                        if (allUsersRecords != null && allUsersRecords.Count > 0)
                        {
                            foreach (var sharUser in allUsersRecords)
                            {
                                await _appEntitySharingRepository.DeleteAsync(sharUser);
                            }
                            await CurrentUnitOfWork.SaveChangesAsync();
                        }
                    }
                }
            }

        }
        public async Task SaveSpreadSheetJson(long dashboardId, JObject spreadSheet,bool isDashboard =true)
        {

            var dashboardObjectTypeId = isDashboard ? await _helper.SystemTables.GetEntityObjectTypeDashboard():
                                        await _helper.SystemTables.GetEntityObjectTypeSpreadsheet();
            var dashboardObj = await _appEntityRepository.GetAll()
                   .Where(z => z.EntityObjectTypeId == dashboardObjectTypeId
                     && z.Id == dashboardId).FirstOrDefaultAsync();
            if (dashboardObj != null)
            {
                var fileCategory =  await _helper.SystemTables.GetAttachmentCategoryId("FILE");
                var fileName = dashboardId.ToString()+".json";
                var filePath = _appConfiguration[$"Attachment:PathTemp"] + @"\"
+ AbpSession.TenantId.ToString() + @"\" + fileName;
                var json = spreadSheet.ToString(Formatting.Indented);

                await System.IO.File.WriteAllTextAsync(
                    filePath,
                    json);

                AppEntityDto dashboardEntity = new AppEntityDto();
                dashboardEntity = ObjectMapper.Map<AppEntityDto>(dashboardObj);
                dashboardEntity.EntityAttachments = new List<AppEntityAttachmentDto>();
                dashboardEntity.EntityAttachments.Add(new AppEntityAttachmentDto { 
                    FileName= fileName,
                    guid= null,
                    DisplayName= fileName,
                    Url= filePath,
                    AttachmentCategoryId= fileCategory
                });
                await _appEntitiesAppService.SaveEntity(dashboardEntity);
                

               
            }
        }
        public async Task<List<ExtraAttribute>> GetTableFieldsList(string tableName)
        {
            List<ExtraAttribute> returnList = new List<ExtraAttribute>();
            var sydobjct =await _sydObjectRepository.GetAll()
                .Where(z => z.Name == tableName).FirstOrDefaultAsync();
            if (sydobjct != null)
            {
                var fieldsList = await _iAppFieldManagerAppService.GetFields(new GetFieldsInput { 
                    SelectedObjectId= sydobjct.Id,AllFields= true,IncludeDeletedAppliedFields= true,MaxResultCount=1000
                    });
                if (fieldsList != null && fieldsList.TotalCount > 0)
                {
                    foreach (var field in fieldsList.Items)
                    {

                        ExtraAttribute fieldData = new ExtraAttribute();
                        fieldData.DataType = field.FieldTypeName;
                        fieldData.Name = field.FieldName;
                        fieldData.Code = field.FieldCode; 
                        fieldData.AttributeId= field.Id;
                        fieldData.Description = field.Description;
                        if (field.SettingValues != null && field.SettingValues.Count > 0)
                        {
                            var lookup = field.SettingValues.Where(z => z.SettingFieldName.ToUpper() == "ISLOOKUP").FirstOrDefault();
                            if (lookup != null)
                            {
                                if (lookup.Value.ToUpper() == "TRUE")
                                {
                                    fieldData.IsLookup = true;
                                    var lookupEntity = field.SettingValues.Where(z => z.SettingFieldName.ToUpper() == "ENTITYOBJECTTYPECODE").FirstOrDefault();
                                    if (lookupEntity != null)
                                    {
                                        fieldData.EntityObjectTypeCode = lookupEntity.Value;
                                    }
                                }
                            }
                            var validEntries = field.SettingValues.Where(z => z.SettingFieldName.ToUpper() == "VALIDENTRIES").FirstOrDefault();
                            if (validEntries != null)
                                fieldData.ValidEntries = validEntries.Value;
                            var dataSourceAPI = field.SettingValues.Where(z => z.SettingFieldName.ToUpper() == "DATASOURCEAPI").FirstOrDefault();
                            if (dataSourceAPI!=null &&!string.IsNullOrEmpty(dataSourceAPI.Value))
                            {
                                fieldData.DataSource = new DataSource();
                                fieldData.DataSource.Api = dataSourceAPI.Value;
                                var dataSourceService = field.SettingValues.Where(z => z.SettingFieldName.ToUpper() == "DATASOURCESERVICE").FirstOrDefault();
                                if(dataSourceService!=null && !string.IsNullOrEmpty(dataSourceService.Value))
                                    fieldData.DataSource.Service = dataSourceService.Value;
                                var dataSourceParameter = field.SettingValues.Where(z => z.SettingFieldName.ToUpper() == "DATASOURCEPARAMETER").FirstOrDefault();
                                if (dataSourceParameter != null && !string.IsNullOrEmpty(dataSourceParameter.Value))
                                    fieldData.DataSource.Parameter= dataSourceParameter.Value;
                                var dataSourceValueParameter = field.SettingValues.Where(z => z.SettingFieldName.ToUpper() == "DATASOURCEVALUEPARAMETER").FirstOrDefault();
                                if (dataSourceValueParameter != null && !string.IsNullOrEmpty(dataSourceValueParameter.Value))
                                    fieldData.DataSource.ValueParameter = dataSourceValueParameter.Value;
                            }

                        }
                        returnList.Add(fieldData);
                    }

                }
            }
            return  returnList.OrderBy(z => z.Name).ToList();
        }
        public async Task<onetouch.AppDashboards.Dtos.DynamicQueryResult> GetAllTableData(onetouch.AppDashboards.Dtos.DynamicQueryInput input)
        {
            input.TenantId = long.Parse(AbpSession.TenantId.ToString());
            //if (input.TableName.ToUpper() == "APPTRANSACTIONHEADERS")
            //{
            //    input.Conditions = new List<DynamicCondition>();
            //    input.Conditions.Add(new DynamicCondition
            //    {
            //        Field = "PriceLevel",
            //        Operator = "eq",
            //        Value = "MSRP",
            //        OrWithList = new List<DynamicCondition>()
            //    {new DynamicCondition { Field = "reference", Operator = "neq", Value = "",
            //        AndWithList  = new List<DynamicCondition>() {new  DynamicCondition
            //        {Field = "BuyerCompanyName", Value = "FRAME 2",
            //        Operator = "eq" } } } }
            //    });
            //    DynamicCondition con = new DynamicCondition();
            //    con.Operator = "eq";
            //    con.Field = "SellerCompanySSIN";
            //    con.Value = "Business-000000000023";
            //    con.AndWithList = new List<DynamicCondition>();
            //    //con.AndWithList.Add(new DynamicCondition 
            //    // m{Field="SellerCompanyName",Value="",Operator="neq" });
            //    con.AndWithList.Add(new DynamicCondition
            //    {
            //        Field = "SellerCompanyName",
            //        Value = "ABN Inc",
            //        Operator = "eq",
            //        OrWithList =
            //        new List<DynamicCondition>() { new DynamicCondition
            //        { Operator="eq" , Field="SellerCompanyName", Value="FRAME 2" } }
            //    });
                 
            //    input.Conditions.Add(con);
            //}

            DynamicQueryAppService dynamicQueryAppService = new DynamicQueryAppService(UnitOfWorkManager.Current.GetDbContext<onetouchDbContext>());
            var returnResult = await dynamicQueryAppService.Query(input);
            return returnResult;
        }
        public async Task<List<TableInfo>> GetTablesList() 
        {
            List<TableInfo> returnList = new List<TableInfo>();
            var dataTree = await _iAppFieldManagerAppService.GetObjectTypeTree();
            if (dataTree != null && dataTree.Count() > 0)
            {
                foreach (var node in dataTree)
                {
                    var objectCode = await _helper.SystemTables.GetObjectCodeById(node.SycObjectId);
                    var dataObjects = FindAllByNodeType(node, "DataObject", objectCode, node.SycObjectId);
                    if (dataObjects != null && dataObjects.Count > 0)
                    {
                        returnList.AddRange(dataObjects);
                    }
                }
            }
            return returnList;

        }
        public static List<TableInfo> FindAllByNodeType(
    ObjectTypeTreeNodeDto obj,
    string nodeType, string parentObjectCode,long parentObjectId)
        {
            var results = new List<TableInfo>();

            if (obj == null)
                return results;

            if (obj.NodeType == nodeType)
                results.Add(new TableInfo {TableName= obj.Name,
                    ObjectCode= parentObjectCode,
                ObjectId = parentObjectId
                });

            foreach (var child in obj.Children)
            {
                results.AddRange(
                    FindAllByNodeType(child, nodeType, parentObjectCode, parentObjectId));
            }

            return results;
        }
    }
}
