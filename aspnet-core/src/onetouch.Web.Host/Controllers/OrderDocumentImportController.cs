using System.IO;
using System.Threading.Tasks;
using Abp.AspNetCore.Mvc.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using onetouch.AppSiiwiiTransaction.OrderImport;

namespace onetouch.Web.Controllers
{
    [AbpMvcAuthorize]
    [Route("api/services/app/orderDocumentImport")]
    public class OrderDocumentImportController : Abp.AspNetCore.Mvc.Controllers.AbpController
    {
        private const long MaxUploadSizeBytes = 20 * 1024 * 1024;
        private readonly IOrderDocumentImportAppService _orderDocumentImportAppService;

        public OrderDocumentImportController(IOrderDocumentImportAppService orderDocumentImportAppService)
        {
            _orderDocumentImportAppService = orderDocumentImportAppService;
        }

        [HttpPost("extract")]
        [RequestSizeLimit(MaxUploadSizeBytes)]
        [Consumes("multipart/form-data")]
        public async Task<OrderImportDraftDto> Extract([FromForm] IFormFile file, [FromForm] string extractedText)
        {
            if (file == null)
            {
                throw new Abp.UI.UserFriendlyException("Choose a PDF, XLSX, or EML order document to import.");
            }

            using var memoryStream = new MemoryStream();
            await file.CopyToAsync(memoryStream);

            return await _orderDocumentImportAppService.ExtractAsync(new OrderImportFile
            {
                FileName = Path.GetFileName(file.FileName),
                ContentType = file.ContentType,
                Content = memoryStream.ToArray(),
                ExtractedText = extractedText
            });
        }
    }
}
