using System.Net;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.RazorPages;
using PowerDNS_Web.Pages;
using PowerDNS_Web.Services.DB;

if (args.Length != 2)
    throw new ArgumentException("Supply the repository root and output directory.");

var root = Path.GetFullPath(args[0]);
var output = Path.GetFullPath(args[1]);
Directory.CreateDirectory(output);
using var demo = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(root, "deploy", "stand", "demo.json")));

var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    ApplicationName = typeof(ZonesModel).Assembly.GetName().Name,
    ContentRootPath = output,
    WebRootPath = Path.Combine(root, "wwwroot")
});
builder.Logging.ClearProviders();
builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
{
    ["MySQLConnection:Server"] = "demo",
    ["MySQLConnection:User"] = "preview",
    ["MySQLConnection:Database"] = "powerdnsweb",
    ["pdns:Url"] = "http://authoritative.test",
    ["pdns:Api_Key"] = "authoritative",
    ["pdns:Default_A"] = "192.0.2.10",
    ["recursor:Url"] = "http://recursor.test",
    ["recursor:Api_Key"] = "recursor",
    ["recursor:Enabled"] = "Enabled"
});
builder.Services.AddLocalization(options => options.ResourcesPath = "Resources");
builder.Services.AddAuthorization();
builder.Services.AddRazorPages().AddMvcOptions(options => options.Filters.Add<ExportPageFilter>())
    .AddViewLocalization();
builder.Services.AddSingleton<ApplicationDatabase>();
builder.Services.AddSingleton<IHttpClientFactory>(new ExportDnsApi(demo.RootElement));

await using var app = builder.Build();
app.Urls.Add("http://127.0.0.1:0");
app.UseRequestLocalization(new RequestLocalizationOptions().SetDefaultCulture("ru")
    .AddSupportedCultures("ru", "en").AddSupportedUICultures("ru", "en"));
app.UseRouting();
app.Use(async (context, next) =>
{
    context.User = new ClaimsPrincipal(new ClaimsIdentity(new[]
    {
        new Claim(ClaimTypes.Name, "demo"),
        new Claim(ClaimTypes.Role, "Administrator")
    }, "static-export"));
    await next();
});
app.UseAuthorization();
app.MapRazorPages();
await app.StartAsync();
using var client = new HttpClient { BaseAddress = new Uri(app.Urls.Single()) };
var pages = new Dictionary<string, string>
{
    ["index"] = "/",
    ["zones"] = "/zones",
    ["records"] = "/zone/sandbox.test",
    ["axfr"] = "/zones/axfr?zoneName=sandbox.test.",
    ["recursor"] = "/recursor",
    ["users"] = "/users",
    ["settings"] = "/settings",
    ["logs"] = "/logs",
    ["login"] = "/login"
};
var data = JsonSerializer.Serialize(demo.RootElement);
foreach (var language in new[] { "ru", "en" })
{
    var directory = Path.Combine(output, language);
    Directory.CreateDirectory(directory);
    foreach (var (name, route) in pages)
    {
        var html = await client.GetStringAsync(route + (route.Contains('?') ? "&" : "?") + "culture=" + language);
        if (!html.Contains("<script src=\"/js/i18n.js\"", StringComparison.Ordinal))
            throw new InvalidOperationException($"Could not insert the browser demo into {route}.");

        html = html.Replace("<body ", $"<body data-stand-page=\"{name}\" ", StringComparison.Ordinal)
            .Replace("<script src=\"/js/i18n.js\"", $"""
                <script type="application/json" id="stand-data">{data}</script>
                <script src="/stand.js"></script>
                <script src="/js/i18n.js"
                """, StringComparison.Ordinal);
        await File.WriteAllTextAsync(Path.Combine(directory, name + ".html"), html);
    }
}
await app.StopAsync();

sealed class ExportDnsApi(JsonElement demo) : HttpMessageHandler, IHttpClientFactory
{
    public HttpClient CreateClient(string name) => new(this, disposeHandler: false);

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var uri = request.RequestUri!;
        var path = uri.AbsolutePath;
        var body = path.EndsWith("/zones", StringComparison.Ordinal)
            ? demo.GetProperty(uri.Host == "recursor.test" ? "forwardZones" : "zones").GetRawText()
            : path.EndsWith("/zones/sandbox.test.", StringComparison.Ordinal)
                ? demo.GetProperty("zones")[0].GetRawText()
                : "[]";
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(body, Encoding.UTF8, "application/json")
        });
    }
}

sealed class ExportPageFilter : IAsyncPageFilter
{
    public Task OnPageHandlerSelectionAsync(PageHandlerSelectedContext context) => Task.CompletedTask;

    public async Task OnPageHandlerExecutionAsync(PageHandlerExecutingContext context, PageHandlerExecutionDelegate next)
    {
        if (context.HandlerInstance is userModel users)
        {
            users.main_table = new() { new() { username = "demo", role = "Administrator" } };
            users.ViewData["AdminCount"] = 1;
            context.Result = new PageResult();
        }
        else if (context.HandlerInstance is loginModel login)
        {
            login.ViewData["SettingsCheck"] = "True";
            context.Result = new PageResult();
        }
        else
        {
            await next();
        }
    }
}
