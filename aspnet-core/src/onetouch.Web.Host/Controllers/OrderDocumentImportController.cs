using System;
using System.IO;
using System.Collections.Generic;
using System.Threading.Tasks;
using Abp.AspNetCore.Mvc.Authorization;
using Abp.Runtime.Session;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;
using onetouch.AppSiiwiiTransaction.OrderImport;

namespace onetouch.Web.Controllers
{
    [AbpMvcAuthorize]
    [Route("api/services/app/orderDocumentImport")]
    public class OrderDocumentImportController : Abp.AspNetCore.Mvc.Controllers.AbpController
    {
        private const long MaxUploadSizeBytes = 20 * 1024 * 1024;
        private readonly IOrderDocumentImportAppService _orderDocumentImportAppService;
        private readonly IAbpSession _session;
        private readonly ILogger<OrderDocumentImportController> _logger;
        private readonly IImportedSalesOrderAppService _salesOrders;

        public OrderDocumentImportController(IOrderDocumentImportAppService orderDocumentImportAppService,
            IAbpSession session, ILogger<OrderDocumentImportController> logger, IImportedSalesOrderAppService salesOrders)
        {
            _orderDocumentImportAppService = orderDocumentImportAppService;
            _session = session;
            _logger = logger;
            _salesOrders = salesOrders;
        }

        [HttpGet("variants")]
        public Task<List<ImportedOrderVariant>> Variants([FromQuery] string code) => _salesOrders.GetVariantsAsync(code);

        [HttpPost("approve")]
        public Task<ImportedOrderApproval> Approve([FromBody] ImportedSalesOrderInput order) => _salesOrders.ApproveAsync(order);

        [HttpPost("create-sales-order")]
        public Task<long> CreateSalesOrder([FromBody] ImportedOrderCreateInput input) => _salesOrders.CreateAsync(input);

        [HttpGet("progress/{id:guid}")]
        public IActionResult Progress(Guid id)
        {
            if (!_session.UserId.HasValue) return Unauthorized();
            return Ok(OrderImportProgressStore.Get(_session.TenantId, _session.UserId.Value, id));
        }

        [HttpPost("extract")]
        [RequestSizeLimit(MaxUploadSizeBytes)]
        [Consumes("multipart/form-data")]
        public async Task<OrderImportDraftDto> Extract([FromForm] IFormFile file, [FromForm] Guid? progressId)
        {
            if (file == null)
            {
                throw new Abp.UI.UserFriendlyException("Choose a PDF, XLSX, or EML order document to import.");
            }

            var tenant = _session.TenantId;
            var user = _session.UserId;
            var track = progressId.HasValue && user.HasValue;
            if (track) OrderImportProgressStore.Start(tenant, user.Value, progressId.Value);
            void Report(string stage, string message)
            {
                if (track) OrderImportProgressStore.Add(tenant, user.Value, progressId.Value, stage, message);
                _logger.LogInformation("Order import {ProgressId} {Stage}: {Message}", progressId, stage, message);
            }
            try
            {
                Report("source", "Upload received. Preparing the document.");
                using var memoryStream = new MemoryStream();
                await file.CopyToAsync(memoryStream);
                var draft = await _orderDocumentImportAppService.ExtractAsync(new OrderImportFile
                {
                    FileName = Path.GetFileName(file.FileName),
                    ContentType = file.ContentType,
                    Content = memoryStream.ToArray(),
                    Progress = Report
                });
                Report("complete", "Order draft is ready for review.");
                return draft;
            }
            catch
            {
                Report("error", "Order processing failed. See the error message for details.");
                throw;
            }
            finally
            {
                if (track) OrderImportProgressStore.Complete(tenant, user.Value, progressId.Value);
            }
        }
    }
}
