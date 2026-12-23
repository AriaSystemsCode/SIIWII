using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Abp.UI;
using Microsoft.EntityFrameworkCore;
using onetouch.AppEntities;
using onetouch.AppEntities.Dtos;
using onetouch.AppItems.Dtos;
using onetouch.Attachments;
using onetouch.Globals.Dtos;

namespace onetouch.AppItems
{
    public partial class AppItemsAppService
    {
        // Keep hyphens and underscores inside codes. Only trailing markers are reserved.
        private static readonly Regex ImageSuffix = new Regex(@"_(default|[0-9]+)$",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        private static string ImportImageKey(string file, out bool isDefault)
        {
            isDefault = false;
            if (string.IsNullOrWhiteSpace(file) || Path.GetFileName(file) != file ||
                !Regex.IsMatch(file, @"^[ivc]-.+\.(jpg|jpeg|png)$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant))
                return null;

            var stem = Path.GetFileNameWithoutExtension(file);
            bool sequence = false;
            for (var match = ImageSuffix.Match(stem); match.Success; match = ImageSuffix.Match(stem))
            {
                if (match.Groups[1].Value.Equals("default", StringComparison.OrdinalIgnoreCase))
                {
                    if (isDefault) return null;
                    isDefault = true;
                }
                else
                {
                    if (sequence) return null;
                    sequence = true;
                }
                stem = stem.Substring(0, match.Index);
            }
            return stem.Length > 2 && !string.IsNullOrWhiteSpace(stem.Substring(2)) ? stem.Trim().ToUpperInvariant() : null;
        }

        private sealed class ImageImportTarget
        {
            public string Key;
            public string Name;
            public long EntityId;
            public bool HasDefault;
            public AppItemtExcelRecordDTO Row;
        }

        private async Task<List<ImageImportTarget>> FindExistingImageTargets(HashSet<string> keys)
        {
            var targets = new List<ImageImportTarget>();
            foreach (var batch in ChunkList(keys.Where(k => k[0] != 'C').Select(k => k.Substring(2)).Distinct(), 500))
            {
                var items = await _appItemRepository.GetAll().AsNoTracking()
                    .Where(i => i.TenantId == AbpSession.TenantId && i.ItemType == 0 && batch.Contains(i.Code))
                    .Select(i => new { i.Code, i.Name, i.EntityId, i.ParentId,
                        HasDefault = i.EntityFk.EntityAttachments.Any(a => a.IsDefault) }).ToListAsync();
                foreach (var item in items)
                    targets.Add(new ImageImportTarget
                    {
                        Key = (item.ParentId == null ? "I-" : "V-") + item.Code.Trim().ToUpperInvariant(),
                        EntityId = item.EntityId, Name = item.Name, HasDefault = item.HasDefault
                    });
            }
            foreach (var batch in ChunkList(keys.Where(k => k[0] == 'C').Select(k => k.Substring(2)), 500))
            {
                var colors = await _appEntityRepository.GetAll().AsNoTracking()
                    .Where(c => c.TenantId == AbpSession.TenantId && c.EntityObjectTypeId == 16 && batch.Contains(c.Code))
                    .Select(c => new { c.Id, c.Code, c.Name, HasDefault = c.EntityAttachments.Any(a => a.IsDefault) })
                    .ToListAsync();
                foreach (var color in colors)
                    targets.Add(new ImageImportTarget
                    {
                        Key = "C-" + color.Code.Trim().ToUpperInvariant(), EntityId = color.Id,
                        Name = color.Name, HasDefault = color.HasDefault
                    });
            }
            return targets;
        }

        private async Task<List<AppItemtExcelRecordDTO>> MatchImportImages(
            List<AppItemtExcelRecordDTO> rows, string[] files)
        {
            var images = new List<AppItemtExcelRecordDTO>();
            if (files == null || files.Length == 0) return images;

            var parsed = files.Where(f => !string.IsNullOrWhiteSpace(f)).Select(file =>
            {
                var key = ImportImageKey(file, out var primary);
                return new { File = file, Key = key, Primary = primary };
            }).ToList();
            var keys = parsed.Where(p => p.Key != null).Select(p => p.Key).ToHashSet();
            var existing = (await FindExistingImageTargets(keys)).ToLookup(t => t.Key);
            var excel = rows.Select(row => new ImageImportTarget
            {
                Key = row.RecordType == "Color" ? "C-" + row.ExcelDto.ColorCode?.Trim().ToUpperInvariant()
                    : (row.RecordType == "Item" ? "I-" : "V-") + row.Code?.Trim().ToUpperInvariant(),
                Name = row.RecordType == "Color" ? row.ExcelDto.ColorName : row.Name,
                Row = row
            }).ToLookup(t => t.Key);
            var duplicateFiles = parsed.GroupBy(p => p.File, StringComparer.OrdinalIgnoreCase)
                .Where(g => g.Count() > 1).Select(g => g.Key).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var conflicts = parsed.Where(p => p.Primary && p.Key != null).GroupBy(p => p.Key)
                .Where(g => g.Count() > 1).Select(g => g.Key).ToHashSet();
            var previewRoot = _appConfiguration["Attachment:PathTemp"].Replace(_appConfiguration["Attachment:Omitt"], "");

            foreach (var p in parsed)
            {
                var dto = new AppItemExcelDto
                {
                    RecordType = "Image", ProductType = "UnAssigned", Code = "-", Name = "-",
                    ProductDescription = "-", ParentCode = "-", Actions = "",
                    ImagePreview = previewRoot + "/" + p.File, ImageIsDefault = p.Primary
                };
                var image = new AppItemtExcelRecordDTO
                {
                    RecordType = "Image", image = p.File, ExcelDto = dto, Code = "", Name = "",
                    ParentCode = "", Status = "Failed", FieldsErrors = new List<string>()
                };
                images.Add(image);
                if (p.Key == null)
                    image.ErrorMessage = "Use I-<item>, V-<variation> or C-<color> followed by an optional sequence and _default.";
                else if (duplicateFiles.Contains(p.File))
                    image.ErrorMessage = "Duplicate image filename. Rename the file before importing.";
                else if (p.Primary && conflicts.Contains(p.Key))
                    image.ErrorMessage = "Multiple default images for " + p.Key + ". Choose one default.";
                else
                {
                    // A failed or skipped spreadsheet row must never fall through to a database update.
                    var matches = (excel.Contains(p.Key) ? excel[p.Key] : existing[p.Key]).ToList();
                    if (matches.Count != 1)
                    {
                        image.ErrorMessage = matches.Count == 0 ? "Image is not linked to data. No match for " + p.Key
                            : "Multiple records match " + p.Key + ". Link the image manually.";
                        continue;
                    }
                    var target = matches[0];
                    image.Code = p.Key.Substring(2);
                    image.Name = target.Name;
                    if (target.Row?.Status == "Failed")
                    {
                        image.ErrorMessage = "The matching Excel row failed validation.";
                        continue;
                    }
                    if (target.Row != null)
                    {
                        var row = target.Row.ExcelDto;
                        row.Images ??= new List<AppItemImage>();
                        row.Images.Add(new AppItemImage { ImageFileName = p.File, IsDefault = p.Primary });
                        row.ImageFolderName ??= p.File;
                        target.Row.image = row.ImageFolderName;
                    }
                    else
                    {
                        // Same entity IDs and action codes as the existing manual link controls.
                        dto.Code = target.EntityId.ToString();
                        dto.Actions = p.Key[0] == 'I' ? "2" : p.Key[0] == 'V' ? "3" : "4";
                    }
                    if (p.Key[0] == 'C') dto.ColorCode = image.Code;
                    var replacesDefault = p.Primary && existing[p.Key].Any(t => t.HasDefault);
                    image.Status = replacesDefault ? "Warning" : "Passed";
                    image.ErrorMessage = replacesDefault ? "Saving this image will replace the existing default." : "";
                }
            }

            foreach (var row in rows.Where(r => r.Status != "Failed" && (r.RecordType == "Item" || r.RecordType == "Color")
                && !(r.ExcelDto.Images?.Any() ?? false)))
            {
                if (row.Status == "Passed") row.Status = "Warning";
                var warning = "No matching image in the selected folder.";
                row.FieldsErrors.Add(warning);
                if (string.IsNullOrEmpty(row.ErrorMessage)) row.ErrorMessage = warning;
            }
            return images;
        }

        // The server holds all validated rows. The browser may have opened only one page.
        private static void BindUploadedImages(AppItemExcelResultsDTO result, List<AppItemImage> uploads)
        {
            if (uploads == null) return;
            var byName = uploads.GroupBy(u => u.ImageFileName, StringComparer.OrdinalIgnoreCase)
                .Where(g => g.Count() == 1).ToDictionary(g => g.Key, g => g.Single(), StringComparer.OrdinalIgnoreCase);
            var detached = result.ExcelRecords.Where(r => r.RecordType == "Image" &&
                (r.Status == "Failed" || !string.IsNullOrEmpty(r.ExcelDto.Actions)))
                .Select(r => Path.GetFileName(r.ExcelDto.ImagePreview)).ToHashSet(StringComparer.OrdinalIgnoreCase);
            foreach (var row in result.ExcelRecords)
            {
                var dto = row.ExcelDto;
                if (row.RecordType == "Image")
                {
                    var name = Path.GetFileName(dto.ImagePreview);
                    if (string.IsNullOrWhiteSpace(name) || !byName.TryGetValue(name, out var upload))
                    {
                        row.Status = "Failed";
                        continue;
                    }
                    row.image = upload.ImageGuid + Path.GetExtension(name);
                    continue;
                }
                if (dto.Images == null) continue;
                dto.Images.RemoveAll(img => detached.Contains(img.ImageFileName) || !byName.ContainsKey(img.ImageFileName));
                foreach (var img in dto.Images)
                    img.ImageGuid = byName[img.ImageFileName].ImageGuid;
            }
        }

        private void SaveImportedImages(AppEntity entity, List<AppItemImage> images, long categoryId,
            string categoryCode, string attributes = null)
        {
            if (images == null || images.Count == 0) return;
            if (images.Count(i => i.IsDefault) > 1)
                throw new UserFriendlyException($"Only one default image is allowed for {entity.Code}.");

            var links = entity.EntityAttachments ??= new List<AppEntityAttachment>();
            var tenant = (AbpSession.TenantId ?? -1).ToString();
            var folder = Path.Combine(_appConfiguration["Attachment:Path"], tenant);
            var temp = Path.Combine(_appConfiguration["Attachment:PathTemp"], tenant);
            Directory.CreateDirectory(folder);
            var primary = links.FirstOrDefault(a => a.IsDefault && a.AttachmentFk?.Name != "noimage_item.jpg");
            foreach (var image in images)
            {
                var name = image.ImageFileName;
                if (!Guid.TryParseExact(image.ImageGuid, "D", out _) || string.IsNullOrEmpty(name) ||
                    Path.GetFileName(name) != name || !Regex.IsMatch(name, @"\.(jpg|jpeg|png)$", RegexOptions.IgnoreCase))
                    throw new UserFriendlyException($"Invalid uploaded image for {entity.Code}.");

                var storedName = image.ImageGuid + Path.GetExtension(name);
                var destination = Path.Combine(folder, storedName);
                var link = links.FirstOrDefault(a => string.Equals(a.AttachmentFk?.Name, name, StringComparison.OrdinalIgnoreCase)
                    || string.Equals(a.AttachmentFk?.Attachment, storedName, StringComparison.OrdinalIgnoreCase));
                if (!string.Equals(link?.AttachmentFk?.Attachment, storedName, StringComparison.OrdinalIgnoreCase))
                {
                    if (!TryCopyPublicationFile(Path.Combine(temp, storedName), destination))
                        throw new UserFriendlyException($"Upload missing for {name}. Please upload the image again.");
                    if (link == null)
                    {
                        link = new AppEntityAttachment
                        {
                            AttachmentCategoryId = categoryId, AttachmentCategoryCode = categoryCode,
                            EntityCode = entity.Code, Attributes = image.Attributes ?? attributes
                        };
                        links.Add(link);
                    }
                    link.AttachmentFk = new AppAttachment { Name = name, Attachment = storedName, TenantId = AbpSession.TenantId };
                }
                if (image.IsDefault || primary == null) primary = link;
            }
            foreach (var link in links)
                link.IsDefault = link == primary;
        }

        private async Task SaveImportColorRow(AppItemtExcelRecordDTO row, ExcelRecordRepeateHandler handler)
        {
            var code = row.ExcelDto.ColorCode?.Trim();
            if (string.IsNullOrEmpty(code)) return;
            var color = await _appEntityRepository.GetAll()
                .Include(e => e.EntityAttachments).ThenInclude(a => a.AttachmentFk)
                .Where(e => e.EntityObjectTypeId == 16 && e.Code == code &&
                    (e.TenantId == AbpSession.TenantId || e.TenantId == null))
                .OrderByDescending(e => e.TenantId == AbpSession.TenantId).FirstOrDefaultAsync();
            if (color != null && (color.TenantId != AbpSession.TenantId ||
                handler == ExcelRecordRepeateHandler.IgnoreDuplicatedRecords)) return;
            if (color == null)
            {
                var id = await _appEntitiesAppService.SaveEntity(new AppEntityDto
                {
                    Code = code, Name = row.ExcelDto.ColorName, EntityObjectTypeId = 16,
                    ObjectId = await _helper.SystemTables.GetObjectLookupId()
                });
                color = await _appEntityRepository.GetAsync(id);
            }
            SaveImportedImages(color, row.ExcelDto.Images, 3, null);
            await CurrentUnitOfWork.SaveChangesAsync();
        }

        private async Task SaveLinkedImportImages(List<AppItemtExcelRecordDTO> rows)
        {
            var pending = new Dictionary<long, List<AppItemImage>>();
            var kinds = new Dictionary<long, string>();
            foreach (var row in rows.Where(r => r.Status != "Failed" && r.RecordType == "Image" &&
                (r.ExcelDto.Actions == "2" || r.ExcelDto.Actions == "3" || r.ExcelDto.Actions == "4")))
            {
                foreach (var value in row.ExcelDto.Code.Split(',').Distinct())
                {
                    if (!long.TryParse(value, out var id) || id <= 0)
                        throw new UserFriendlyException("Invalid image target. Please link the image again.");
                    if (!pending.TryGetValue(id, out var files))
                    {
                        files = new List<AppItemImage>();
                        pending.Add(id, files);
                        kinds.Add(id, row.ExcelDto.Actions);
                    }
                    files.Add(new AppItemImage
                    {
                        ImageFileName = Path.GetFileName(row.ExcelDto.ImagePreview),
                        ImageGuid = Path.GetFileNameWithoutExtension(row.image),
                        IsDefault = row.ExcelDto.ImageIsDefault
                    });
                }
            }
            foreach (var batch in ChunkList(pending.Keys, 500))
            {
                var items = await _appItemRepository.GetAll().AsNoTracking()
                    .Where(i => i.TenantId == AbpSession.TenantId && i.ItemType == 0 && batch.Contains(i.EntityId))
                    .Select(i => new { i.EntityId, i.ParentId, Color = i.EntityFk.EntityExtraData
                        .Where(d => d.AttributeId == 101).Select(d => d.AttributeCode).FirstOrDefault() })
                    .ToDictionaryAsync(i => i.EntityId);
                var entities = await _appEntityRepository.GetAll()
                    .Where(e => e.TenantId == AbpSession.TenantId && batch.Contains(e.Id))
                    .Include(e => e.EntityAttachments).ThenInclude(a => a.AttachmentFk).ToListAsync();
                if (entities.Count != batch.Count)
                    throw new UserFriendlyException("An image target is no longer available. Please validate again.");
                foreach (var entity in entities)
                {
                    items.TryGetValue(entity.Id, out var item);
                    var kind = kinds[entity.Id];
                    if (kind == "4" ? entity.EntityObjectTypeId != 16 :
                        item == null || (kind == "3") != item.ParentId.HasValue)
                        throw new UserFriendlyException($"Invalid image target for {entity.Code}.");
                    SaveImportedImages(entity, pending[entity.Id], 3, null,
                        kind == "3" && !string.IsNullOrEmpty(item.Color) ? "101=" + item.Color : null);
                    entity.TimeStamp = DateTime.Now;
                }
            }
            if (pending.Count > 0) await CurrentUnitOfWork.SaveChangesAsync();
        }
    }
}
