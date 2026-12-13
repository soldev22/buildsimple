# BuildSimple

BuildSimple is a Next.js project questionnaire that creates a project brief and
optionally sends the non-contact project details to Microsoft Foundry for an
AI-generated feasibility assessment, risks, recommendations, and follow-up
questions.

## Local development

Install dependencies and copy the example environment file:

```powershell
npm install
Copy-Item .env.example .env.local
```

Configure these values in `.env.local`:

```text
AZURE_AI_ENDPOINT=https://<resource>.services.ai.azure.com
AZURE_AI_MODEL_DEPLOYMENT=<deployment-name>
AZURE_STORAGE_BLOB_ENDPOINT=https://<account>.blob.core.windows.net
AZURE_STORAGE_CONTAINER=enquiries
AZURE_STORAGE_DIMENSIONS_TABLE=dimensions
AZURE_COSMOS_ENDPOINT=https://<account>.documents.azure.com:443/
AZURE_COSMOS_DATABASE=buildsimple
BUILDSIMPLE_DEFAULT_TENANT_ID=soldev-ltd
AZURE_TENANT_ID=<azure-directory-id>
AZURE_CLIENT_ID=<vercel-workload-application-id>
AUTH_MICROSOFT_ENTRA_ID_ID=<application-client-id>
AUTH_MICROSOFT_ENTRA_ID_SECRET=<development-client-secret>
AUTH_MICROSOFT_ENTRA_ID_ISSUER=https://<tenant-id>.ciamlogin.com/<tenant-id>/v2.0
AUTH_URL=http://localhost:3000
AUTH_SECRET=<high-entropy-session-secret>
# Temporary fallback only while Entra sign-in is being verified:
POSTMARK_SERVER_TOKEN=<server-token>
POSTMARK_FROM_EMAIL=<verified-sender>
POSTMARK_MESSAGE_STREAM=outbound
BUILDER_ENQUIRY_EMAIL=<temporary-builder-email>
```

Generate `AUTH_SECRET` separately from the Entra client secret:

```powershell
npx auth secret
```

Sign in with the Azure CLI, select the subscription containing the Foundry
resource, and start the app:

```powershell
az login
npm run dev
```

The signed-in developer needs the `Foundry User` or `Cognitive Services OpenAI
User` role on the Foundry account, plus `Storage Blob Data Contributor` and
`Storage Table Data Contributor` on the storage account. The developer also
needs `Cosmos DB Built-in Data Contributor` scoped to the BuildSimple database.

## Reviewer links

An expiring reviewer link lets an external or automated reviewer walk through
the full project flow without Entra sign-in. Set `REVIEW_LINK_SECRET` (at least
32 random characters) in the environment, then generate a link valid for up to
30 days:

```powershell
$env:REVIEW_LINK_SECRET = "<same value as the deployment>"
node scripts/create-review-link.mjs 7
```

Opening the link sets an HTTP-only cookie and signs the visitor in as an
isolated `client` whose projects belong only to that link. Reviewers cannot see
other customers' projects, the account list, or cost-record imports. Rotating
or removing `REVIEW_LINK_SECRET` revokes every outstanding link.

Open [http://localhost:3000](http://localhost:3000).

## Authenticated project planning and photo dimensions

The `/plan-project` **Plan a project** workflow requires Microsoft Entra
External ID sign-in before the questionnaire opens. After completing the
project brief, including a required phone number, confirmation of the project
address, approximate property age, and main construction type, a client can
request an assessment. The assessment is kept out of the creation-page summary
and is included in the saved report.

After the assessment, a **Measurements and fixtures** step asks the client to
add each room or area with its length × width × height in metres, plus fixture
counts (sockets, light fittings, switches, radiators, windows, doors, extractor
fans, alarms, data points and sanitaryware). BuildSimple calculates each
space's floor area, gross wall area and volume, and totals the floor area. The
client can optionally enter a manual total floor area, which overrides the
calculated total for the report front page and cost per m². Measurements can be
skipped, but at least one
measured space is required before a cost estimate is generated. Spaces and
fixtures are passed to the evidence check and estimate, shown in report section
02, and editable from the dashboard.

The image-upload panel includes a photo
guidance video placeholder and guides the client to:

1. Select one or more photos into a local gallery.
2. Choose a photo and draw a reference line over an item with a known size.
3. Enter that reference size in millimetres.
4. Draw at least one additional line to see an approximate calculated
   dimension.
5. Continue from the image panel to final confirmation and save the project
   with its measurements.

Before final confirmation, the client must either mark the project as having no
images or add, describe, calibrate, and measure every included project image.
Image measurement is available only within this image-upload panel. The panel
accepts both file selection and drag-and-drop. Included images are stored
privately and embedded in the generated corporate report with their accepted
dimension annotations.

Before final confirmation, photos use browser object URLs and remain on the
device. Confirming the project stores source photos in the private Blob
container under an owner-scoped `dimension-projects/` prefix and editable
calibration and measurement data in Cosmos DB. Ownership comes from the
verified Entra subject and email, not browser input. Clients can reopen their
own projects; approved builder staff can view every project in their configured
BuildSimple tenant. Saved report management is available from the authenticated
`/dashboard` route, while `/plan-project` remains focused on creating a new
project. The legacy `/dimensions` URL redirects to `/plan-project`.

The page can also create a portable editable JSON file, an annotated image, and
a PDF measurement sheet in the browser. Calculated dimensions are approximate
because perspective changes scale across a photograph; the reference and
measured lines should remain on the same flat surface.

## Customer authentication

Auth.js uses the `microsoft-entra-id` provider with the BuildSimple customer
tenant and requests only `openid`, `profile`, and `email`. For local
development, register this callback URL:

```text
http://localhost:3000/api/auth/callback/microsoft-entra-id
```

For the production Vercel deployment, set `AUTH_URL` to the deployment origin
and register its HTTPS callback URL, for example:

```text
AUTH_URL=https://buildsimple-seven.vercel.app
https://buildsimple-seven.vercel.app/api/auth/callback/microsoft-entra-id
```

The BuildSimple customer tenant's canonical issuer is:

```text
https://e92b9231-6cfb-4829-8763-1f4c01afc041.ciamlogin.com/e92b9231-6cfb-4829-8763-1f4c01afc041/v2.0
```

Entra application roles are read only from the signed token. `Builder` grants
tenant-wide builder access, and `PlatformAdministrator` currently grants the
same project access within the trusted server-configured tenant. Users without
either privileged role are treated as clients, including new self-service
sign-ups. Tenant membership comes from server configuration, never browser
input. Assign privileged roles explicitly in Entra and do not infer them from
email addresses.

Existing email-owned Cosmos records remain available to the matching verified
email during the migration. New authenticated projects and dimension sets use
the stable Entra subject as their owner. The project-planning workflow accepts
only a full Microsoft Entra session.

Keep the Entra client secret and `AUTH_SECRET` in a secure hosting secret store
or Key Vault in production, rotate the development credential before it
expires, use HTTPS, and add the deployed HTTPS callback URL to the app
registration.

## Azure resource authentication

Vercel deployments use OIDC workload identity federation so the application
does not store a long-lived Azure credential. Create a single-tenant Microsoft
Entra app registration for the Vercel workload and add a federated credential
with:

```text
Issuer: https://oidc.vercel.com/<vercel-team-slug>
Subject: owner:<vercel-team-slug>:project:<vercel-project-name>:environment:production
Audience: api://AzureADTokenExchange
```

Set the app registration's directory and application IDs in Vercel as
`AZURE_TENANT_ID` and `AZURE_CLIENT_ID`. Grant its service principal `Foundry
User` or `Cognitive Services OpenAI User` on the Foundry account, `Storage Blob
Data Contributor` and `Storage Table Data Contributor` on the storage account,
and `Cosmos DB Built-in Data Contributor` scoped to the BuildSimple database.
Vercel also needs the remaining values from `.env.example` configured for the
Production environment. Do not copy `.env.local` into source control.

Local development continues to use `DefaultAzureCredential`, including the
Azure CLI identity. A non-Vercel production host uses managed identity.

Do not configure an API key. Model credentials are resolved only on the server
and are never sent to the browser. Contact details are excluded from AI
requests.

Blob CORS must allow `GET`, `HEAD`, `PUT`, and `OPTIONS` from the deployed site
origin so authenticated clients can use short-lived user-delegation SAS URLs.
Do not use a wildcard production origin.

Confirmed enquiries are saved as persistent BuildSimple projects after the
client enters minimal applicant address details, explicitly requests the
assessment, answers any simple clarification questions, adds final information,
and checks the confirmation box. A blocking progress panel remains visible
while the report is generated. No enquiry email is sent. The generated
corporate report is stored privately and made available as a download. Its
front page contains the applicant details, required phone number, and executive
summary. Project overview, annotated images, evidence review, estimate basis,
and cost tables use clearly separated pages. The project overview also includes
an address-based Google Maps link. Signed-in users can reopen saved reports, edit the structured
project details, clarifications, assessment, photos, and linked measurements,
then regenerate the PDF with all retained and newly added pictures. Deleting a
project requires confirmation and permanently removes its report, project
photos, measurement sets, and measurement photos. Clients can manage only their
own projects; approved builder staff can manage projects in their tenant.
Price what-if conversations open on a separate authenticated dashboard page
and remain preview-only, without replacing the saved baseline estimate.

Cost estimates are optional rather than part of the assessment flow. When
creating or regenerating a report, the user can request an early UK project
estimate while retaining the client's stated requirements. Before preparing
requested pricing, BuildSimple compares the brief and follow-up answers with
the uploaded-photo descriptions and cautious visual observations, recording
material contradictions or uncertainties for the report. The application
calculates one displayed amount per work package at the midpoint of the initial
planning range, then calculates subtotal, contingency, VAT, and the total
deterministically. Local price variation commentary is not displayed. Selected
reports clearly state that the estimate is planning guidance rather than a
contractor quotation.

Before requesting prices, the end user must include at least one project image
and annotate every image with a known reference dimension. The estimate API
rejects missing, mismatched, uncalibrated, or unmeasured photo evidence. The
assessment service compares the brief, clarifications, image observations, and
dimensions, and classifies the result as either project-specific or generic
public-reference guidance.

Project estimates contain a specific task list with labour durations in 0.1-day
increments and a material schedule with calculated quantities and rounded
purchasable order quantities. Costs are separated into labour, materials, and
other project costs. The generated report and dashboard include these schedules
and list any verified cost-record sources actually used. When no matching
verified rates are available, the output must be labelled as lower-confidence
generic public-reference guidance rather than presenting invented source
citations.

Saved projects with an estimate also provide a persistent, preview-only cost
challenge chat on the dashboard. Clients can ask what-if questions about scope
changes and compare the recalculated scenario with the saved baseline. The
scenario does not alter the report estimate, and potentially mandatory
accessibility, safety, planning, building-control, structural, or energy work is
flagged for professional or authority confirmation rather than silently
removed.

## Verified cost records

Phase 1 pricing data is imported through a strict CSV workflow rather than
being treated as verified merely because it was generated by a model. Create
the Cosmos DB container configured by `AZURE_COSMOS_COSTS_CONTAINER` (default
`costRecords`) with partition key `/tenantId`. Authenticated users with either
the `Builder` or `PlatformAdministrator` application role can see the dashboard
importer and call `POST /api/cost-records/import`; imported matrices remain
isolated to the signed-in account's configured tenant.

The starter file is available at
[`public/templates/garage-conversion-cost-records.csv`](public/templates/garage-conversion-cost-records.csv).
It contains 20 common garage-conversion work packages as drafts with no
invented prices. Draft records may leave rates and evidence fields empty.
Before a row can use `verified` status it must contain low and high rates, an
effective date, a source name and reference, and a reviewer. Imports are
transactional, limited to 100 records and 1 MB, and return row-specific
validation errors without writing any records when validation fails.

Supported units are `m2`, `linear_m`, `item`, `day`, `hour`, and `fixed_sum`.
Specification levels are `budget`, `standard`, `premium`, and
`not_applicable`. Imported source evidence and reviewer details are retained
with each tenant-partitioned record so later retrieval can exclude drafts and
retired rates.

## Validation

```powershell
npm run lint
npm test
npm run build
```
