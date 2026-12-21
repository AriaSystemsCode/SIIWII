using Abp.Application.Services.Dto;
using onetouch.AppEntities.Dtos;
using onetouch.AppItems;
using onetouch.AppItems.Dtos;
using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace onetouch.AppMarketplaceItems.Dtos
{
    public class GetAppMarketItemForViewDto
    {
        public AppItemDto AppItem { get; set; }
        public bool Selected { get; set; }
        //I46[Start]
        public string SellerSSIN { set; get; }
        //I46[End]
        //I48[Start]
        public double NumberOfReviews { get; set; }
        public decimal AverageRating { get; set; }
        //I48[End]
    }
    public class GetAppMarketplaceItemDetailForViewDto
    {
        public AppMarketplaceItemForViewDto AppItem { get; set; }

        //I46[Start]
        public string SellerSSIN { set; get; }
        public string SellerCompanyName { set; get; }
        public string SellerBranchSSIN { set; get; }
        public string SellerBranchName { set; get; }
        public long SellerMarketPlaceAccountId { set; get; }
        //I46[End]
        //I49[Start]
        public string ShowMSRP { set; get; }
        public string ShowStockAvailability { set; get; }
        public string ShowInOutStockFlag { set; get; }
        public string ShowWarningLabelMajorOutStockFlag { set; get; }
        //I49[End]
    }
    public class GetAppMarketplaceItemWithPagedAttributesForViewInput : GetAppItemWithPagedAttributesInput
    {

        //public GetAppItemExtraAttributesInput GetAppItemAttributesInputForAttachments { get; set; }
        public GetAppItemExtraAttributesInput GetAppItemAttributesInputForExtraData { get; set; }
        //MMT
        public string CurrencyCode { get; set; }
        public string BuyerAccountSSIN { set; get; }
        public string SellerAccountSSIN { set; get; }
        public string PriceLevel { set; get; }
        public long TransactionId { set; get; }

    }
    public class AppMarketplaceItemForViewDto : GetAppMarketplaceItemDto
    {
        public string StatusCode { get; set; }
        //I49-MMT[Start]
        public string BrandAttchment { set; get; } 
        //I49-MMT[End]
        public string Brand { set; get; }
        public string ProductLabel { set; get; }
        public DateOnly? StartShipDate { get; set; }
        public DateOnly? SoldOutDate { get; set; }
        public String MaterialContent { get; set; }

        public decimal MinMSRP{ get; set; }
        public decimal MaxMSRP { get; set; }

        public decimal? MinSpecialPrice { get; set; } = null;
        public decimal? MaxSpecialPrice { get; set; } = null;

        public int totalCategory { get; set; }

        public int totalClassification { get; set; }

        public int totalDepartment { get; set; }

        public virtual PagedResultDto<string> EntityCategoriesNames { get; set; }

        public virtual PagedResultDto<string> EntityDepartmentsNames { get; set; }

        public virtual PagedResultDto<string> EntityClassificationsNames { get; set; }

        //look to be removed if could handle performance
        public List<ExtraAttribute> extraAttributesVar { get; set; }
        public virtual bool OrderByPrePack { set; get; }
        public virtual bool HasPriceLevel { get; set; }
        
    }
    public class MarketplaceExtraDataAttrDto
    {
        public string extraAttrUsage { get; set; }

        public string extraAttrName { get; set; }
        public int selectedValuesTotalCount { get; set; }
        public string extraAttrDataType { get; set; } // Abdo added this
        public long extraAttributeId { get; set; }
        public List<MarketplaceExtraDataSelectedValues> selectedValues { get; set; }

    }
    public class MarketplaceExtraDataSelectedValues
    {
        //Iteration#42,1 MMT 08/20/2024 Add new property for the code[Start]
        public string Code { get; set; }
        //Iteration#42,1 MMT 08/20/2024 Add new property for the code[End]
        public string value { get; set; }
        public int TotalCount { get; set; }
        public virtual List<AppEntityAttachmentDto> EntityAttachments { get; set; }
        public virtual AppEntityAttachmentDto DefaultEntityAttachment { get; set; }
        public virtual List<MarketplaceEDRestAttributes> EDRestAttributes { get; set; }
        //T-SII-20230818.0003,1 MMT 08/23/2023 Display the Product Solid color or image in the Marketplace product detail page[Start]
        public virtual string ColorImage { set; get; }
        public virtual string ColorHexaCode{ set; get; }
        //T-SII-20230818.0003,1 MMT 08/23/2023 Display the Product Solid color or image in the Marketplace product detail page[End]
    }
    public class MarketplaceEDRestAttributes
    {
        public string ExtraAttrName { get; set; }
        public int TotalCount { get; set; }
        public long ExtraAttributeId { get; set; }
        public virtual List<MarketplaceLookupLabelDto> Values { get; set; }

    }
    public class MarketplaceLookupLabelDto
    {
        public long Value { get; set; }

        public string Label { get; set; }
        public string Code { get; set; }

        //mmt
        public long? StockAvailability { get; set; }
        //MMT
        public bool? IsHostRecord { get; set; }
        public long? OrderedQty { get; set; } = 0;
        public string SSIN { get; set; }
        public long? NoOfAvailablePrepacks { get; set; }
        public long? SizeRatio { get; set; }
        public long? OrderedPrePacks { get; set; } = 0;
        public decimal Price { set; get; }
    }
    public class GetAppMarketplaceItemDto : EntityDto<long>
    {

        public string SSIN { get; set; }

        [StringLength(AppItemConsts.MaxCodeLength, MinimumLength = AppItemConsts.MinCodeLength)]
        public string Code { get; set; }

        [StringLength(AppItemConsts.MaxNameLength, MinimumLength = AppItemConsts.MinNameLength)]
        public string Name { get; set; }

        public virtual long EntityId { get; set; }

        public string Description { get; set; }

        public decimal Price { get; set; }
        public long StockAvailability { get; set; }

        public string Status { get; set; }

        public long EntityObjectTypeId { get; set; }
        public string EntityObjectTypeName { get; set; }

        public virtual byte ItemType { get; set; }

        public virtual byte SharingLevel { get; set; }

        public long? ParentId { get; set; }

        public long? ListingItemId { get; set; }

        public bool Published { get; set; }

        public bool Listed { get; set; }

        public IList<ItemSharingDto> ItemSharing { get; set; }

        public virtual PagedResultDto<AppEntityCategoryDto> EntityCategories { get; set; }
        public virtual IList<AppEntityCategoryDto> EntityCategoriesAdded { get; set; }
        public virtual IList<AppEntityCategoryDto> EntityCategoriesRemoved { get; set; }

        public virtual PagedResultDto<AppEntityCategoryDto> EntityDepartments { get; set; }
        public virtual IList<AppEntityCategoryDto> EntityDepartmentsAdded { get; set; }
        public virtual IList<AppEntityCategoryDto> EntityDepartmentsRemoved { get; set; }


        public virtual PagedResultDto<AppEntityClassificationDto> EntityClassifications { get; set; }
        public virtual IList<AppEntityClassificationDto> EntityClassificationsAdded { get; set; }
        public virtual IList<AppEntityClassificationDto> EntityClassificationsRemoved { get; set; }

        public virtual IList<AppEntityAttachmentDto> EntityAttachments { get; set; }

        public IList<AppEntityExtraDataDto> EntityExtraData { get; set; }

        public virtual IList<VariationItemDto> VariationItems { get; set; }

        public List<MarketplaceExtraDataAttrDto> ExtraDataAttr { get; set; }
        public List<MarketplaceExtraDataAttrDto> Recommended { get; set; }
        public List<MarketplaceExtraDataAttrDto> Additional { get; set; }
        public List<MarketplaceExtraDataAttrDto> variations { get; set; }
        //MMT
        public List<AppItemPriceInfo> AppItemPriceInfos { get; set; }
        public List<AppItemSizesScaleInfo> AppItemSizesScaleInfo { get; set; }
        public long? SycIdentifierId { get; set; }
        public virtual string ManufacturerCode { get; set; }
        //MMT
    }
}
