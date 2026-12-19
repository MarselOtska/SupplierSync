# Dependencies and credits

SupplierSync is an original project by [Marsel Otska](https://github.com/MarselOtska). The [project notice](LICENSE) applies to original work. The projects listed here retain their own copyright and license terms.

## What to install

| Task | Requirements |
| --- | --- |
| Start the local demo | Docker Engine or Docker Desktop with Compose v2 and network access to the registries |
| Build the API, worker and optional audit consumer directly | .NET 10 SDK and NuGet access |
| Develop the website | Node.js 24 and npm. Run `npm ci` in `web` |
| Run integration tests | Python 3 and Docker Compose. Queue tests also use AWS CLI v2 with local Floci endpoints |
| Run browser checks | Chrome, or Playwright Chromium with `PW_CHANNEL=chromium` |
| Run local Kubernetes | kind, kubectl and Helm |
| Provision AWS infrastructure | Terraform, AWS CLI v2, kubectl, Helm and a configured sandbox account. Real AWS resources incur charges |

The default Compose stack uses emulated AWS services. Kafka and RabbitMQ are optional. See the [run instructions](README.md#run-locally), [web guide](web/README.md) and [AWS deployment guide](docs/aws.md).

## Service images

The [Compose manifest](compose.yaml) defines the images and profiles. The [.NET Dockerfile](Dockerfile) builds the backend. The [web Dockerfile](web/Dockerfile) uses Node and nginx. Each upstream image includes its own software and notices.

| Container image | Role |
| --- | --- |
| `postgres:17-alpine` | PostgreSQL storage |
| `floci/floci` | Local S3 and SQS |
| `amazon/aws-cli:latest` | Bucket and queue initialization |
| `otel/opentelemetry-collector-contrib:0.130.0` | OpenTelemetry Collector |
| `prom/prometheus:v3.5.0` | Prometheus metric storage |
| `grafana/grafana:12.1.0` | Grafana dashboards |
| `jaegertracing/all-in-one:1.69.0` | Jaeger tracing |
| `apache/kafka:4.0.0` | Optional Kafka audit stream |
| `rabbitmq:4.1.0-management` | Optional RabbitMQ delivery |

## Direct .NET packages

Versions come from the project files. License expressions come from the installed NuGet manifests. Run `dotnet package list --include-transitive` after restoring the solution for the full dependency tree.

| Package | Version | License |
| --- | --- | --- |
| [Microsoft.AspNetCore.OpenApi](https://www.nuget.org/packages/Microsoft.AspNetCore.OpenApi/10.0.2) | 10.0.2 | MIT |
| [Microsoft.OpenApi](https://www.nuget.org/packages/Microsoft.OpenApi/2.13.1) | 2.13.1 | MIT |
| [Scalar.AspNetCore](https://www.nuget.org/packages/Scalar.AspNetCore/3.6.0) | 3.6.0 | MIT |
| [AWSSDK.S3](https://www.nuget.org/packages/AWSSDK.S3/4.1.4.3) | 4.1.4.3 | Apache-2.0 |
| [AWSSDK.SecurityToken](https://www.nuget.org/packages/AWSSDK.SecurityToken/4.1.3.3) | 4.1.3.3 | Apache-2.0 |
| [AWSSDK.SQS](https://www.nuget.org/packages/AWSSDK.SQS/4.1.0.6) | 4.1.0.6 | Apache-2.0 |
| [DocumentFormat.OpenXml](https://www.nuget.org/packages/DocumentFormat.OpenXml/3.5.1) | 3.5.1 | MIT |
| [Confluent.Kafka](https://www.nuget.org/packages/Confluent.Kafka/2.16.0) | 2.16.0 | Apache-2.0 |
| [Npgsql.EntityFrameworkCore.PostgreSQL](https://www.nuget.org/packages/Npgsql.EntityFrameworkCore.PostgreSQL/10.0.2) | 10.0.2 | PostgreSQL |
| [OpenTelemetry.Exporter.OpenTelemetryProtocol](https://www.nuget.org/packages/OpenTelemetry.Exporter.OpenTelemetryProtocol/1.21.0) | 1.21.0 | Apache-2.0 |
| [OpenTelemetry.Extensions.Hosting](https://www.nuget.org/packages/OpenTelemetry.Extensions.Hosting/1.21.0) | 1.21.0 | Apache-2.0 |
| [OpenTelemetry.Instrumentation.AspNetCore](https://www.nuget.org/packages/OpenTelemetry.Instrumentation.AspNetCore/1.21.0) | 1.21.0 | Apache-2.0 |
| [RabbitMQ.Client](https://www.nuget.org/packages/RabbitMQ.Client/7.3.0) | 7.3.0 | Apache-2.0 OR MPL-2.0 |

## Web application packages

| Package | Locked version | Declared license |
| --- | --- | --- |
| [@fontsource-variable/dm-sans](https://www.npmjs.com/package/@fontsource-variable/dm-sans) | 5.3.1 | OFL-1.1 |
| [@fontsource/ibm-plex-mono](https://www.npmjs.com/package/@fontsource/ibm-plex-mono) | 5.3.2 | OFL-1.1 |
| [@fontsource/instrument-serif](https://www.npmjs.com/package/@fontsource/instrument-serif) | 5.3.1 | OFL-1.1 |
| [@number-flow/react](https://www.npmjs.com/package/@number-flow/react) | 0.6.2 | MIT |
| [@radix-ui/react-tooltip](https://www.npmjs.com/package/@radix-ui/react-tooltip) | 1.4.4 | MIT |
| [class-variance-authority](https://www.npmjs.com/package/class-variance-authority) | 0.7.1 | Apache-2.0 |
| [clsx](https://www.npmjs.com/package/clsx) | 2.1.1 | MIT |
| [framer-motion](https://www.npmjs.com/package/framer-motion) | 15.0.2 | MIT |
| [lucide-react](https://www.npmjs.com/package/lucide-react) | 1.91.0 | ISC |
| [papaparse](https://www.npmjs.com/package/papaparse) | 5.7.2 | MIT |
| [pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist) | 6.5.438 | Apache-2.0 |
| [react](https://www.npmjs.com/package/react) | 19.3.1 | MIT |
| [react-dom](https://www.npmjs.com/package/react-dom) | 19.3.1 | MIT |
| [tailwind-merge](https://www.npmjs.com/package/tailwind-merge) | 3.7.3 | MIT |
| [tw-animate-css](https://www.npmjs.com/package/tw-animate-css) | 1.4.0 | MIT |

## Web build and test packages

| Package | Locked version | Declared license |
| --- | --- | --- |
| [@tailwindcss/vite](https://www.npmjs.com/package/@tailwindcss/vite) | 4.3.5 | MIT |
| [@types/node](https://www.npmjs.com/package/@types/node) | 26.6.12 | MIT |
| [@types/papaparse](https://www.npmjs.com/package/@types/papaparse) | 5.5.3 | MIT |
| [@types/react](https://www.npmjs.com/package/@types/react) | 19.3.3 | MIT |
| [@types/react-dom](https://www.npmjs.com/package/@types/react-dom) | 19.3.0 | MIT |
| [@vitejs/plugin-react](https://www.npmjs.com/package/@vitejs/plugin-react) | 6.3.1 | MIT |
| [oxlint](https://www.npmjs.com/package/oxlint) | 1.97.0 | MIT |
| [playwright](https://www.npmjs.com/package/playwright) | 1.66.0 | Apache-2.0 |
| [tailwindcss](https://www.npmjs.com/package/tailwindcss) | 4.3.5 | MIT |
| [typescript](https://www.npmjs.com/package/typescript) | 7.0.2 | Apache-2.0 |
| [vite](https://www.npmjs.com/package/vite) | 8.4.2 | MIT |


The [npm lockfile](web/package-lock.json) records transitive packages and integrity hashes. Run `npm ls --all` inside `web` after installing dependencies to inspect the installed tree. Check each upstream license and accompanying notices when distributing a build.

## Design attribution

- The console adapts [Skiper UI](https://skiper-ui.com) interactions for counters, tooltips, navigation and blur. The [component sources](web/src/components/ui/skiper-ui) and console footer retain the credit.
- Instrument Serif, DM Sans and IBM Plex Mono are self-hosted via Fontsource. The font packages include the respective SIL Open Font License texts.
- [Lucide](https://lucide.dev/license) supplies interface icons.
- The [sync engine](web/public/sync-engine.webp) was rendered in Blender for this project. The [recovery video](web/public/recovery.mp4) visualizes a local test trace. See [measurements](docs/results.md) for the conditions.


## Optional operations tooling

The companion plugin needs WordPress with application passwords, WooCommerce and a transactional MySQL-compatible database. Local verification used WooCommerce 11.4.1 and MariaDB 11.8.10. Neither is bundled. Queue scaling requires [KEDA](https://keda.sh/) and AWS workload identity. Workspace isolation tests use Bash, curl, OpenSSL and Python 3. Restore tests use PostgreSQL tools inside the Compose database container. See the [operator guide](docs/operations.md).
