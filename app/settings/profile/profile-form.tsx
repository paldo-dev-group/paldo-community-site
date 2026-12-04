"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { OPEN_TO_LABEL, OPEN_TO_OPTIONS, PROFESSION_LABEL, PROFESSION_OPTIONS } from "@/lib/validation/profile";
import { addLinkAction, saveProfileAction, type ProfileFormState } from "./actions";

type Initial = {
  displayName: string; headline: string; bio: string; location: string; skills: string;
  openTo: string[]; visibility: "members" | "public"; profession: string; listedInDirectory: boolean;
};

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p id={`${id}-hint`} className="text-sm text-muted-foreground">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
const desc = (id: string, hint: boolean, err: boolean) => [hint ? `${id}-hint` : "", err ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;

export function ProfileForm({ initial }: { initial: Initial }) {
  const [state, action, pending] = useActionState<ProfileFormState, FormData>(saveProfileAction, {});
  const e = (k: string) => state.errors?.[k]?.[0];
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.message && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">{state.message}</p>}
      {state.saved && <p role="status" className="rounded-md border bg-muted p-3 text-sm">Profile saved.</p>}

      <Field id="displayName" label="Display name" error={e("displayName")}>
        <Input id="displayName" name="displayName" defaultValue={initial.displayName} maxLength={60} required
          aria-invalid={Boolean(e("displayName"))} aria-describedby={desc("displayName", false, Boolean(e("displayName")))} />
      </Field>
      <Field id="headline" label="Headline" hint="For example: Full-stack developer at Acme." error={e("headline")}>
        <Input id="headline" name="headline" defaultValue={initial.headline} maxLength={100}
          aria-invalid={Boolean(e("headline"))} aria-describedby={desc("headline", true, Boolean(e("headline")))} />
      </Field>
      <Field id="bio" label="Bio" hint="Plain text, up to 500 characters." error={e("bio")}>
        <Textarea id="bio" name="bio" defaultValue={initial.bio} maxLength={500} rows={4}
          aria-invalid={Boolean(e("bio"))} aria-describedby={desc("bio", true, Boolean(e("bio")))} />
      </Field>
      <Field id="location" label="Location" hint="City or province." error={e("location")}>
        <Input id="location" name="location" defaultValue={initial.location} maxLength={60}
          aria-invalid={Boolean(e("location"))} aria-describedby={desc("location", true, Boolean(e("location")))} />
      </Field>
      <Field id="skills" label="Skills" hint="Separate with commas. Up to 10, 30 characters each." error={e("skills")}>
        <Input id="skills" name="skills" defaultValue={initial.skills}
          aria-invalid={Boolean(e("skills"))} aria-describedby={desc("skills", true, Boolean(e("skills")))} />
      </Field>

      <Field id="profession" label="Role" hint="Shown on your card in the Paldo Gang directory, where members can filter by it.">
        <select id="profession" name="profession" defaultValue={initial.profession} aria-describedby="profession-hint"
          className="h-10 rounded-lg border bg-background px-2 text-sm">
          <option value="">Not set</option>
          {PROFESSION_OPTIONS.map((o) => <option key={o} value={o}>{PROFESSION_LABEL[o]}</option>)}
        </select>
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Open to</legend>
        {OPEN_TO_OPTIONS.map((o) => (
          <label key={o} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="openTo" value={o} defaultChecked={initial.openTo.includes(o)} />
            {OPEN_TO_LABEL[o]}
          </label>
        ))}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Who can see my profile</legend>
        <label className="flex items-start gap-2 text-sm">
          <input type="radio" name="visibility" value="members" defaultChecked={initial.visibility === "members"} className="mt-1" />
          <span>Signed-in members only (recommended)</span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="radio" name="visibility" value="public" defaultChecked={initial.visibility === "public"} className="mt-1" />
          <span>Anyone on the internet, including search engines</span>
        </label>
      </fieldset>

      <div className="flex flex-col gap-1">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="listedInDirectory" defaultChecked={initial.listedInDirectory} className="mt-1" aria-describedby="listed-hint" />
          <span>Show me in the Paldo Gang directory</span>
        </label>
        <p id="listed-hint" className="ml-6 text-sm text-muted-foreground">
          Signed-in members see everyone who is listed. Guests only see you there if your profile is public.
        </p>
      </div>

      <Button type="submit" disabled={pending} className="self-start">{pending ? "Saving…" : "Save profile"}</Button>
    </form>
  );
}

export function AddLinkForm({ disabled }: { disabled: boolean }) {
  const [state, action, pending] = useActionState<ProfileFormState, FormData>(addLinkAction, {});
  const err = state.errors?.url?.[0];
  return (
    <form action={action} className="flex flex-col gap-1.5" noValidate>
      <Label htmlFor="url">Add a link</Label>
      <div className="flex flex-wrap gap-2">
        <Input id="url" name="url" inputMode="url" placeholder="github.com/yourname" disabled={disabled} className="min-w-56 flex-1"
          aria-invalid={Boolean(err)} aria-describedby={err ? "url-error" : "url-hint"} />
        <Button type="submit" disabled={pending || disabled} variant="secondary">{pending ? "Adding…" : "Add"}</Button>
      </div>
      <p id="url-hint" className="text-sm text-muted-foreground">
        {disabled ? "You've reached the limit of 10 links." : "We recognise GitHub, LinkedIn, X, YouTube and more automatically."}
      </p>
      {err && <p id="url-error" role="alert" className="text-sm text-destructive">{err}</p>}
    </form>
  );
}
