# Product

<!-- impeccable:product-schema 1 -->

Inferred from the project brief and repository on 2026-12-12; no interview round was run. Every fact below is labeled confirmed (stated in the brief or proven by the code) or inferred.

## Platform

web

## Users

- Inferred: operations leads at wholesalers and technical leads at e-commerce agencies who receive stock feeds from several suppliers and push them into a storefront.
- Confirmed: interviewers and technical reviewers evaluating the project as a senior backend and cloud portfolio piece.

## Product Purpose

Confirmed: SupplierSync takes supplier stock files, validates every row, applies valid changes in batches and syncs them to a storefront, so a bad file or an offline storefront never produces wrong stock. Success for the landing page: a visitor opens the outage demo or requests a feed audit.

## Positioning

Confirmed mechanism: version-aware writes (an older update can never overwrite a newer one), a durable job ID so a retried delivery never applies twice, and a reject report so a bad row never disappears silently. Inferred differentiator now being built: accept the formats suppliers actually send (CSV today; Excel and JSON in progress; PDF with a human review queue planned).

## Operating Context

Confirmed: a single Compose command runs the API, worker, Postgres, Floci (S3 and SQS emulator), a fake storefront, Grafana and Jaeger. The console at /console drives real imports against that stack.

## Capabilities and Constraints

- Confirmed: CSV ingestion, validation, reject report, retries, dead-letter queue with redrive, version-aware sync, OpenTelemetry traces.
- In progress: Excel (XLSX) and JSON ingestion.
- Not built: PDF extraction and the review queue. Must be labeled as coming next.
- The commercial offer is a sales hypothesis, not a validated business.

## Brand Commitments

Confirmed: the Column design system (attachment supplied by the owner) is the binding visual base: pale cool canvas, navy ink, halftone dot art, translucent cards, a bounded deep-teal chapter. The owner asked for an Apple-style liquid glass layer on floating elements.

## Evidence on Hand

- Measured on the demo machine only: 20,000-row outage runs, drain times recorded in docs/results.md (they vary between runs; never present them as throughput or SLA).
- Absent, must not be fabricated: customers, logos, testimonials, uptime figures, pricing commitments, revenue.

## Product Principles

1. Nothing wrong reaches the store: every rejected or uncertain row is visible and explained.
2. Show the mechanism, do not assert it: the live outage demo is the proof.
3. Honest numbers only, labeled with where they were measured.
4. Small first step for the buyer: a free feed audit, not a contract.

## Accessibility & Inclusion

Inferred: WCAG 2.2 AA. Respect reduced motion and reduced transparency preferences; full keyboard operation.
