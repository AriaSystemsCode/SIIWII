# Order import providers

The order importer selects a provider using `OrderImport:Provider`. The current host configuration selects `Gemini`. `Ollama` and `OpenAI` remain available through the same provider interface.

## Configure Gemini

Create an API key in [Google AI Studio](https://aistudio.google.com/) and give the backend process these settings through its secret store or environment variables.

```powershell
$env:OrderImport__Provider = "Gemini"
$env:OrderImport__Gemini__ApiKey = "<your Gemini API key>"
$env:OrderImport__Gemini__Model = "gemini-4-hydrogen"
$env:OrderImport__Gemini__TimeoutSeconds = "180"
```

Restart the C# backend after changing its environment. Keep the key in server-side secrets. Do not commit it or put it in Angular. The configured model must be available to the API project.

## Processing

Angular uploads the original file. For Gemini, the backend forwards standalone PDFs and supported email PDF attachments as PDF data, including scanned pages. The combined PDF limit is 12 MB. For other providers, the backend extracts selectable PDF text. The backend also reads XLSX cells and EML bodies and supported attachments.

For standalone PDFs with selectable text, Gemini's native PDF attempt is limited to 35 seconds by default. If it times out or is temporarily unavailable, the backend retries using extracted text. Set `OrderImport:Gemini:PdfNativeTimeoutSeconds` to adjust the native attempt. Scanned PDFs continue to use the configured Gemini timeout.

The import requests a JSON draft without AI catalog tool calls. After extraction, the backend automatically runs the shared MCP tool executor's product validation and detail checks under the current tenant. Exact matches receive stock and price checks. Description suggestions require review. The order price is preserved. Users can recheck products in Angular. The provider does not create transactions.

Stock checks include quantities across repeated matched lines. Price comparisons require one default catalog price in the order currency. Other cases are marked for review.

Source text beyond 100,000 characters is truncated and the draft includes a warning. Scanned PDFs require OCR when using a text-only provider.

To switch back to the local provider, set `OrderImport__Provider` to `Ollama` and restart the backend.
