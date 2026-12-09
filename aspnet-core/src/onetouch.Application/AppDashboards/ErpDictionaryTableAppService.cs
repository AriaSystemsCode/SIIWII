using System;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Threading.Tasks;
using Abp.Application.Services;
using Abp.Authorization;
using Abp.UI;
using Microsoft.Extensions.Configuration;
using Newtonsoft.Json.Linq;
using onetouch.Configuration;

namespace onetouch.AppDashboards
{
    [AbpAuthorize]
    public class ErpDictionaryTableAppService : onetouchAppServiceBase
    {
        private const string ErpApiBaseUrl = "https://webapi.siiwii.net/app.publish/api/DictionaryTable/";
        private const int PageSize = 10;
        private static readonly HttpClient HttpClient = new HttpClient(
            new HttpClientHandler { AllowAutoRedirect = false });

        private readonly IConfigurationRoot _configuration;

        public ErpDictionaryTableAppService(IAppConfigurationAccessor appConfigurationAccessor)
        {
            _configuration = appConfigurationAccessor.Configuration;
        }

        public async Task<JToken> GetPmprjdtPage(int skipCount = 0)
        {
            if (skipCount < 0)
            {
                throw new UserFriendlyException("The ERP page offset cannot be negative.");
            }

            var username = _configuration["ERP_WINDOWS_USER"];
            var password = _configuration["ERP_WINDOWS_PASSWORD"];
            if (string.IsNullOrWhiteSpace(username) || string.IsNullOrEmpty(password))
            {
                throw new UserFriendlyException("ERP API credentials are not configured on the server.");
            }

            var query = "CompanyID=01"
                + "&tableName=PMPRJDT"
                + "&whereCondition=1%3D1"
                + "&pageSize=" + PageSize
                + "&skip=" + skipCount;

            using (var request = new HttpRequestMessage(HttpMethod.Get, new Uri(new Uri(ErpApiBaseUrl), "GetTableData?" + query)))
            {
                var credentials = Convert.ToBase64String(Encoding.UTF8.GetBytes(username + ":" + password));
                request.Headers.Authorization = new AuthenticationHeaderValue("Basic", credentials);
                request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));

                using (var response = await HttpClient.SendAsync(request))
                {
                    if (!response.IsSuccessStatusCode)
                    {
                        throw new UserFriendlyException("ERP GetTableData returned HTTP " + (int)response.StatusCode + ".");
                    }

                    var responseBody = await response.Content.ReadAsStringAsync();
                    return JToken.Parse(responseBody);
                }
            }
        }
    }
}
