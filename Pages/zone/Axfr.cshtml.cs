using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.Extensions.Localization;
using PowerDNS_Web.Services;

namespace PowerDNS_Web.Pages.zone;

[Authorize(Roles = "Administrator")]
public class AxfrModel(
    IHttpClientFactory clientFactory,
    IConfiguration configuration,
    IStringLocalizer<SharedResource> localizer,
    ILogger<AxfrModel> logger) : PageModel
{
    private const string MetadataKind = "ALLOW-AXFR-FROM";

    public string ZoneName { get; private set; } = "";
    public bool CanSave { get; private set; }

    [BindProperty]
    public string? AllowedSources { get; set; }

    public Task<IActionResult> OnGetAsync([FromQuery] string zoneName, CancellationToken cancellationToken) =>
        EditAsync(zoneName, sourcesToSave: null, cancellationToken);

    public Task<IActionResult> OnPostAsync([FromQuery] string zoneName, CancellationToken cancellationToken)
    {
        var sources = (AllowedSources ?? "")
            .Split([',', '\r', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(source => source.Equals("AUTO-NS", StringComparison.OrdinalIgnoreCase) ? "AUTO-NS" : source)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();

        return EditAsync(zoneName, sources, cancellationToken);
    }

    private async Task<IActionResult> EditAsync(string zoneName, string[]? sourcesToSave, CancellationToken cancellationToken)
    {
        if (!DnsValidation.IsName(zoneName))
            return NotFound();

        ZoneName = zoneName == "." ? zoneName : zoneName.TrimEnd('.') + ".";
        CanSave = sourcesToSave is not null;
        if (sourcesToSave is not null)
        {
            if (!Request.HasFormContentType || !Request.Form.ContainsKey(nameof(AllowedSources)))
                return BadRequest();

            if (sourcesToSave.Any(source => !IsValidSource(source)))
                ModelState.AddModelError(nameof(AllowedSources), localizer["Axfr.InvalidSources"].Value);

            if (!ModelState.IsValid)
                return Page();
        }

        var apiUrl = configuration["pdns:url"]?.TrimEnd('/');
        var apiKey = configuration["pdns:api_key"];
        if (string.IsNullOrWhiteSpace(apiUrl) || string.IsNullOrWhiteSpace(apiKey))
        {
            TempData["NoteError"] = localizer["Axfr.ApiError"].Value;
            return Page();
        }

        try
        {
            using var client = clientFactory.CreateClient();
            client.DefaultRequestHeaders.Add("X-API-Key", apiKey);
            var zonesUrl = $"{apiUrl}/api/v1/servers/localhost/zones";
            var zones = await client.GetFromJsonAsync<ApiZone[]>(
                $"{zonesUrl}?zone={Uri.EscapeDataString(ZoneName)}&dnssec=false", cancellationToken)
                ?? throw new JsonException("Invalid PowerDNS zone response.");
            var zone = zones.FirstOrDefault(zone => string.Equals(zone.Name, ZoneName, StringComparison.OrdinalIgnoreCase));
            if (zone is null)
                return NotFound();

            var metadataUrl = $"{zonesUrl}/{Uri.EscapeDataString(zone.Id)}/metadata";

            if (sourcesToSave is null)
            {
                using var response = await client.GetAsync(metadataUrl, cancellationToken);
                if (response.StatusCode == HttpStatusCode.NotFound)
                    return NotFound();

                response.EnsureSuccessStatusCode();
                var metadata = await response.Content.ReadFromJsonAsync<ZoneMetadata[]>(cancellationToken)
                    ?? throw new JsonException("Invalid PowerDNS metadata response.");
                AllowedSources = string.Join('\n', metadata.FirstOrDefault(entry => entry.Kind == MetadataKind)?.Metadata ?? []);
                CanSave = true;
                return Page();
            }

            using var update = await client.PutAsJsonAsync($"{metadataUrl}/{MetadataKind}",
                new { kind = MetadataKind, metadata = sourcesToSave }, cancellationToken);
            if (update.StatusCode == HttpStatusCode.NotFound)
                return NotFound();

            update.EnsureSuccessStatusCode();
            TempData["NoteSuccess"] = localizer["Axfr.Saved"].Value;
            return RedirectToPage(new { zoneName = ZoneName });
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or UriFormatException ||
                                  ex is OperationCanceledException && !cancellationToken.IsCancellationRequested)
        {
            logger.LogWarning(ex, "PowerDNS AXFR metadata request failed for {Zone}", ZoneName);
            TempData["NoteError"] = localizer["Axfr.ApiError"].Value;
            return Page();
        }
    }

    private static bool IsValidSource(string value)
    {
        if (value.Equals("AUTO-NS", StringComparison.OrdinalIgnoreCase))
            return true;

        var prefixSeparator = value.IndexOf('/');
        var addressText = prefixSeparator < 0 ? value : value[..prefixSeparator];
        if (addressText.IndexOfAny(['%', '[', ']']) >= 0 || !IPAddress.TryParse(addressText, out var address) ||
            address.AddressFamily == AddressFamily.InterNetwork && address.ToString() != addressText)
            return false;

        return prefixSeparator < 0 || System.Net.IPNetwork.TryParse(value, out _);
    }

    private sealed record ApiZone(string Name, string Id);
    private sealed record ZoneMetadata(string Kind, string[] Metadata);
}
