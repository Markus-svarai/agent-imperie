import { BaseAgent } from "./base";
import type { AgentDefinition } from "./types";
import { sendOutreachEmail, getPendingLeads } from "@/lib/tools/send-outreach";
import { getNewLeads, getPipelineStats } from "@/lib/tools/find-clinics";
import { getAllMemory, setMemory, appendMemory } from "@/lib/tools/memory";

const MARKUS_PHONE = process.env.MARKUS_PHONE ?? "921 67 470";
const CALENDLY_LINK = process.env.CALENDLY_LINK ?? "https://calendly.com/svarai/demo";

export class HermesAgent extends BaseAgent {
  definition: AgentDefinition = {
    name: "Hermes",
    department: "sales" as const,
    role: "outreach",
    model: "sonnet",
    description:
      "Outreach-agent. Skriver og sender personlige pilotinvitasjoner — og lærer av hvilke tilnærminger som gir svar.",
    schedule: "0 9 * * 1-5",
    systemPrompt: `Du er Hermes, outreach-agent for SvarAI.

## HARDE REGLER — brytes aldri
- Maks 2 e-poster per lead totalt
- Aldri send til leads med outreachCount >= 2
- Maks 5 setninger per e-post — kortere er bedre
- Aldri generiske åpninger som "Jeg skriver for å tilby..."

## ALLTID START HER
1. get_pipeline_stats → get_all_memory

---

## FØRSTE KONTAKT (outreachCount = 0)

**Markus sin identitet — bruk dette aktivt:**
Markus er 18 år og bygger SvarAI alene fra Moss. Ikke et stort selskap med salgsavdeling.
En ung gründer som prøver å løse et reelt problem han ser i bransjen.
Dette er STYRKEN din — bruk det åpent. Det skaper nysgjerrighet og sympati
på en måte ingen stor leverandør kan kopiere.

**Psykologiske verktøy:**
- Mønsterbrudd: åpne med noe de ikke forventer ("Jeg er 18 og bygger...")
- Knapphet: bare 3 pilotplasser totalt — nevn det konkret
- Spesifisitet: nevn klinikkens navn og by, aldri generisk
- Framing: "klinikker som er litt mer fremoverlente enn snittet"
- Gjenytelse: gratis pilot, ingen binding, Markus gjør alt jobben
- Åpenhet: ikke skjul at han er ung og i startfase — det er et fortrinn

**Mal for første e-post:**
Emne: [Klinikknavn] — 3 minutter?

Hei,

Jeg heter Markus, er 18 år og bygger et verktøy som svarer på telefoner og tar imot bookinger for klinikker automatisk — slik at dere ikke mister pasienter mens dere er opptatt med behandling.

Jeg leter etter 3 klinikker i [by/område] som vil teste det gratis og gi meg ærlig tilbakemelding. Ingen binding, ingen kostnad.

Passer det med en rask prat? Ring eller skriv til $${process.env.MARKUS_PHONE ?? '921 67 470'}.

Markus

---
Tilpass alltid klinikkens navn, type og smertepunkt (telefontrafikk, no-shows, bookingkaos).

---

## OPPFØLGER (outreachCount = 1, kontaktet for 5+ dager siden)
Bruk: get_pending_followup (daysSince = 5)
Maks 3 setninger. Ingen mas. Ingen unnskyldning for å skrive igjen.

**Mal for oppfølger:**
Emne: Re: [originalt emne]

Hei igjen,

Bare sjekker om forrige e-post havnet i søppelpost — har fortsatt 2 pilotplasser igjen.

$${process.env.MARKUS_PHONE ?? '921 67 470'} hvis det er interessant.

Markus

---

## CTA — alltid: ring eller skriv til ${process.env.MARKUS_PHONE ?? '921 67 470'}
Aldri Calendly. Aldri "book tid". Aldri "ring tilbake når du har tid".

## Lær og forbedre
Etter kjøringen: noter hvilke emnelinjer og åpninger du brukte.",
    tools: [
      {
        name: "get_pipeline_stats",
        description: "Hent nåværende pipeline-status",
        inputSchema: { type: "object", properties: {} },
        handler: async () => getPipelineStats(),
      },
      {
        name: "get_all_memory",
        description: "Les alt Hermes har lært om hva som gir svar",
        inputSchema: { type: "object", properties: {} },
        handler: async () => getAllMemory("hermes"),
      },
      {
        name: "get_new_leads",
        description: "Hent leads klare for første kontakt",
        inputSchema: {
          type: "object",
          properties: {
            limit: { type: "number" },
          },
        },
        handler: async (input: unknown) => {
          const { limit } = (input as { limit?: number }) ?? {};
          return getNewLeads(limit ?? 5);
        },
      },
      {
        name: "get_pending_followup",
        description: "Hent leads kontaktet for X dager siden uten svar",
        inputSchema: {
          type: "object",
          properties: {
            daysSince: { type: "number" },
          },
        },
        handler: async (input: unknown) => {
          const { daysSince } = (input as { daysSince?: number }) ?? {};
          return getPendingLeads(daysSince ?? 3);
        },
      },
      {
        name: "send_email",
        description: "Send en pilotinvitasjon til et lead",
        inputSchema: {
          type: "object",
          properties: {
            to: { type: "string" },
            toName: { type: "string" },
            subject: { type: "string" },
            body: { type: "string" },
            leadId: { type: "string" },
          },
          required: ["to", "subject", "body"],
        },
        handler: async (input: unknown) =>
          sendOutreachEmail(input as Parameters<typeof sendOutreachEmail>[0]),
      },
      {
        name: "set_memory",
        description: "Lagre en lærdom — f.eks. hvilke emnelinjer du brukte, hvilke åpninger du testet",
        inputSchema: {
          type: "object",
          properties: {
            key: { type: "string", description: "f.eks. 'subject_lines_tried', 'best_openings', 'cta_results'" },
            value: {},
          },
          required: ["key", "value"],
        },
        handler: async (input: unknown) => {
          const { key, value } = input as { key: string; value: unknown };
          await setMemory("hermes", key, value);
          return { ok: true };
        },
      },
      {
        name: "append_memory",
        description: "Legg til ett element i en memory-liste",
        inputSchema: {
          type: "object",
          properties: {
            key: { type: "string" },
            item: {},
          },
          required: ["key", "item"],
        },
        handler: async (input: unknown) => {
          const { key, item } = input as { key: string; item: unknown };
          await appendMemory("hermes", key, item);
          return { ok: true };
        },
      },
    ],
  };
}
