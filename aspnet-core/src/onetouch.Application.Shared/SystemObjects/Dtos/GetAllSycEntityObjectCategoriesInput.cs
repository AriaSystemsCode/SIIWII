using Abp.Application.Services.Dto;
using System;
using System.Collections.Generic;
using onetouch.AppMarketplaceItems.Dtos;

namespace onetouch.SystemObjects.Dtos
{
    public class GetAllSycEntityObjectCategoriesInput : PagedAndSortedResultRequestDto
    {
        public string Filter { get; set; }

        public string CodeFilter { get; set; }

        public string NameFilter { get; set; }

        public string SydObjectNameFilter { get; set; }

        public string SycEntityObjectCategoryNameFilter { get; set; }

        public bool Eagger { get; set; }

        public long ObjectId { get; set; }

        public long ParentId { get; set; }

        public bool DepartmentFlag { get; set; } = true;

        public long EntityId { get; set;  }
        public List<long> ExcludeIds { get; set; }
        public bool IncludeResultCount { get; set; }
        //I50[Start]
        public virtual string FilterCondition { set; get; }
        //I50[End]

        public SharingLevels? SharingLevel { get; set; }

        public bool? OnlyAvialbleStock { get; set; }

        public string CurrencyCode { get; set; }
        public string MarketplaceProductFilters { get; set; }
    }
}
