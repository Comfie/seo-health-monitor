"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Download, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText, postJson } from "./forms";
import type { ConfirmedProfile, ProfileField, ProfileObservation } from "@/lib/geo/types";

export const PROFILE_LABELS: Record<ProfileField, string> = { name: "Business name", description: "Business description", offerings: "Products or services", serviceArea: "Service areas (if relevant)", contact: "Public contact details", about: "About page", profiles: "Official public profiles", experience: "Supported history or experience" };

export function GeoRunButton({ websiteId }: { websiteId: number }) {
  const [pending, setPending] = useState(false); const router = useRouter();
  return <Button disabled={pending} onClick={async () => {
    setPending(true);
    try {
      const r = await postJson("/api/beta/geo", { websiteId });
      if (!r.ok) return toast.error(errorText(r, "Assessment could not be completed."));
      router.push(`/beta/geo?website=${websiteId}&assessment=${r.data.id}`); router.refresh();
      toast.success("GEO assessment ready");
    } catch { toast.error("Connection interrupted. Try again."); } finally { setPending(false); }
  }}>{pending ? <Loader2 className="animate-spin" /> : <Sparkles />}Run GEO assessment</Button>;
}

export function GeoProfileForm({ websiteId, confirmed, observations }: { websiteId: number; confirmed: ConfirmedProfile; observations: ProfileObservation[] }) {
  const initial = Object.fromEntries((Object.keys(PROFILE_LABELS) as ProfileField[]).map(field => [field, confirmed[field] ?? observations.find(o => o.field === field && o.value)?.value ?? ""]));
  const [values, setValues] = useState<ConfirmedProfile>(initial); const [confirmedFacts, setConfirmedFacts] = useState(false); const [pending, setPending] = useState(false); const router = useRouter();
  return <form className="mt-4 space-y-4" onSubmit={async e => {
    e.preventDefault(); if (!confirmedFacts) return; setPending(true);
    try {
      const r = await postJson(`/api/beta/websites/${websiteId}/geo-profile`, values, "PUT");
      if (!r.ok) return toast.error(errorText(r, "Could not save the profile."));
      setConfirmedFacts(false); toast.success("Owner-confirmed profile saved. Run an assessment to use this revision."); router.refresh();
    } catch { toast.error("Connection interrupted. Try again."); } finally { setPending(false); }
  }}>
    <p className="text-sm text-muted-foreground">Review the extracted candidates below. Correct them or clear anything you cannot confirm. Saving records your assertions separately; it does not verify or edit the website.</p>
    <div className="grid gap-4 md:grid-cols-2">{(Object.keys(PROFILE_LABELS) as ProfileField[]).map(field => <div key={field} className="space-y-1.5"><label htmlFor={`geo-${field}`} className="text-sm font-medium">{PROFILE_LABELS[field]}</label><Input id={`geo-${field}`} value={values[field] ?? ""} maxLength={1000} onChange={e => { setValues({ ...values, [field]: e.target.value }); setConfirmedFacts(false); }} /></div>)}</div>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={confirmedFacts} required onChange={e => setConfirmedFacts(e.target.checked)} /><span>I have reviewed these facts and confirm they accurately describe this business. Blank fields remain unconfirmed.</span></label>
    <Button type="submit" disabled={pending || !confirmedFacts}>{pending ? <Loader2 className="animate-spin" /> : <Check />}Save confirmed profile</Button>
  </form>;
}

export function GeoExports({ id }: { id: number }) {
  const [provider, setProvider] = useState("OpenAI Codex"); const [pending, setPending] = useState(false);
  const fix = `/api/beta/geo/${id}/export?format=fix&provider=${encodeURIComponent(provider)}`;
  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2">{["pdf", "json", "csv", "md"].map(format => <a key={format} href={`/api/beta/geo/${id}/export?format=${format}`} className={buttonVariants({ variant: "outline", size: "sm" })}><Download className="size-4" />{format.toUpperCase()}</a>)}</div>
    <div className="flex flex-wrap items-center gap-3"><label htmlFor="geo-provider" className="text-sm font-medium">Fix with AI / developer</label><select id="geo-provider" className="max-w-full rounded-md border bg-card p-2 text-sm" value={provider} onChange={e => setProvider(e.target.value)}>{["Claude Code", "OpenAI Codex", "Cursor", "GitHub Copilot", "Human developer"].map(p => <option key={p}>{p}</option>)}</select>
      <Button size="sm" variant="secondary" disabled={pending} onClick={async () => {
        setPending(true); try { const r = await fetch(fix); if (!r.ok) throw new Error(); await navigator.clipboard.writeText(await r.text()); toast.success("Verified implementation instructions copied"); } catch { toast.error("Could not copy instructions. Use Download instructions."); } finally { setPending(false); }
      }}><Copy className="size-4" />Copy instructions</Button><a href={fix} className="text-sm text-primary underline underline-offset-4">Download instructions</a>
    </div><p className="text-xs text-muted-foreground">No AI API or subscription required. Verified corrective findings only; interpretive findings need owner review first.</p>
  </div>;
}
