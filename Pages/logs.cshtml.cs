using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.Extensions.Localization;
using System.Net.Http;
using System.Text.Json;
using System.Threading.Tasks;

namespace PowerDNS_Web.Pages
{
    public class logsModel : PageModel
    {
        // ========================= DEPENDENCIES =========================
        private readonly ILogger<logsModel> _logger;
        private readonly IHttpClientFactory _httpClientFactory;
        private readonly string _pdnsUrl;
        private readonly string _pdnsApiKey;
        private readonly IStringLocalizer _localizer;

        // ========================= CONSTRUCTION =========================
        public logsModel(ILogger<logsModel> logger, IHttpClientFactory httpClientFactory, IConfiguration configuration,
            IStringLocalizerFactory localizers)
        {
            _logger = logger;
            _httpClientFactory = httpClientFactory;
            _localizer = localizers.Create("Pages.logs", typeof(logsModel).Assembly.GetName().Name!);
            _pdnsUrl = configuration["pdns:url"] ?? "";
            _pdnsApiKey = configuration["pdns:api_key"] ?? "";
        }

        // ========================= LOG RETRIEVAL =========================
        public async Task<IActionResult> OnGetLogsAsync()
        {
            try
            {
                using var client = _httpClientFactory.CreateClient();

                // GET POWERDNS AUTHORITATIVE LOGS
                client.DefaultRequestHeaders.Clear();
                client.DefaultRequestHeaders.Add("X-API-Key", _pdnsApiKey);
                var authResponse = await client.GetAsync($"{_pdnsUrl}/api/v1/servers/localhost/statistics");
                var authLogs = await DeserializeLogsAsync(authResponse);

                return new JsonResult(new
                {
                    success = true,
                    authoritativeLogs = authLogs
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Exception in OnGetLogsAsync");
                return StatusCode(500, new { success = false, message = _localizer["Logs_FetchError"].Value });
            }
        }

        // ========================= RESPONSE PARSING =========================
        private async Task<string> DeserializeLogsAsync(HttpResponseMessage response)
        {
            if (!response.IsSuccessStatusCode)
            {
                var errorMessage = await response.Content.ReadAsStringAsync();
                _logger.LogError($"Failed to fetch logs: {errorMessage}");
                return _localizer["Logs_FetchError"].Value;
            }

            var json = await response.Content.ReadAsStringAsync();
            var statsList = JsonSerializer.Deserialize<List<LogEntry>>(json, new JsonSerializerOptions
            {
                PropertyNameCaseInsensitive = true
            });

            var logs = statsList?.FirstOrDefault(s => s.Name == "logmessages")?.GetRawJson();
            if (string.IsNullOrEmpty(logs))
                return _localizer["Logs_NoLogs"].Value;
            return logs.Replace("[", "").Replace("]", "").Replace("{", "").Replace("}", "").Replace("\"", "").Replace(",", "\n");
        }
    }

    public class LogEntry
    {
        public string Name { get; set; } = "";
        public string Type { get; set; } = "";
        public JsonElement Value { get; set; }

        public string GetRawJson() => Value.GetRawText();
    }
}
