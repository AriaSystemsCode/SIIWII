using Abp.Application.Services.Dto;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using System;
using System.Collections.Generic;
using System.Data.Common;
using System.Linq;
using System.Security.Policy;
using System.Text;
using System.Threading.Tasks;

namespace onetouch.AppDashboards.Dtos
{
    public class GetDashboardForViewDto
    {
        public virtual long Id { get; set; }
        public virtual string Title { get; set; }
        public virtual string CreatorUserName { get; set; }
        public virtual long CreatorUserId { get; set; }
        public virtual DateTime? LastModificationDate { get; set; }
        public virtual DateTime? LastViewDate { get; set; }
        public virtual List<onetouch.AppEntities.Dtos.UserInformationDto> SharedWithUsers { get; set; }
        public virtual JObject Spreadsheet { get; set; }
        public virtual string SpreadsheetFilePath { get; set;}
        public virtual bool IsEditable { set; get; }
        public virtual bool IsTheOwner { set; get; }
        public virtual string OwnerUserImg { set; get; }
        public virtual int SharingLevel { get; set; }
        public virtual bool IsDefault { set; get; }
        public virtual bool IsFavorite { get; set; }
    }
    public class GetAllDashboardsInput : PagedAndSortedResultRequestDto
    {
        public string Filter { get; set; }
        public DashboardFilterType SharingLevel { get; set; } = 0;
        public string? TimeZoneValue { get; set; }
        public bool IsDashboard { set; get; } = true;
    }
    public class GetAllFavoriteDashboardsOutputDto
    { 
        public string Title { get; set; }
        public long Id { get; set; }
    }
    public enum DashboardFilterType
    {
        All,
        MyDashboards,
        SharedWithMe 
    }
    public class CreateOrEditDashboard
    {
        public virtual long Id { get; set; }
        public virtual string Title { get; set; }
        public virtual string Description{ get; set; }
        public virtual bool IsDashboard { get; set; } = true;

    }
    public class SharingUserInfo: onetouch.AppEntities.Dtos.UserInformationDto
    { 
        public virtual bool CanEdit { set; get; }
        public virtual bool IsOwner { set; get; }
        public virtual long UserId { get; set; }
        public virtual bool CanView { set; get; }

    }
    public class ShareDashboardInfo
    { 
        public virtual long DashboardId { get; set; }
        public virtual int SharingLevel { get; set; }
        public virtual bool CanEdit{ get; set; }
        public virtual List<ShareWithUser> UsersList{ get; set; }
        public virtual bool IsDashboard { set; get; } = true;

    }
    public class ShareWithUser
    { 
        public virtual long UserId { get;set; }
        public virtual bool CanEdit { get; set; }
        
    }
    public class DynamicQueryInput : PagedAndSortedResultRequestDto
    {
        public long TenantId { set; get; }
        public string TableName { get; set; }

        public List<string> Fields { get; set; }

        public List<DynamicCondition> Conditions { get; set; }
            = new List<DynamicCondition>();
        public DateTime? LastUpdateDate { get; set; }
        public bool ApplyAnyOfConditions { get; set; } = false;
    }
    public class ConditionExp
    {
        public List<string> ExpressionList { get; set; }
        public List<DbParameter> ParameterList { get; set; }
        public bool ApplyAnyOfThisCondition { set; get; }
    }
    public class DynamicCondition
    {
        public string Field { get; set; }
        public string Operator { get; set; }
        public string Value { get; set; }
        public string Value2 { get; set; }
        public List<DynamicCondition> AndWithList { get; set; }
        public List<DynamicCondition> OrWithList { get; set; }
    }

    public class DynamicQueryResult
    {
        public int TotalCount { get; set; }

        public List<Dictionary<string, object>> Items { get; set; }
            = new List<Dictionary<string, object>>();
    }
    public class TableInfo 
    {
        public string TableName { set; get; }
        public string ObjectCode { set; get; }
        public long ObjectId { set; get; }
    }
}
