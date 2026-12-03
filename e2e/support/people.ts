import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Browser, Page } from "@playwright/test";

import { siteConfig } from "../../src/config/site";

/** Variables del Supabase local (las mismas que usa la app). */
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta la variable ${name} (ver e2e/README.md).`);
  return value;
}

const url = () => required("SUPABASE_URL");
const publishableKey = () => required("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");

let adminClient: SupabaseClient | undefined;
/** Cliente con la clave secreta del Supabase local. Se crea al primer uso (así se pueden listar las pruebas sin variables). */
export const admin = new Proxy({} as SupabaseClient, {
  get(_target, property) {
    adminClient ??= createClient(url(), required("SUPABASE_SECRET_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
    const value = Reflect.get(adminClient, property);
    return typeof value === "function" ? value.bind(adminClient) : value;
  },
});

export const LEGAL_VERSION = siteConfig.legalVersion;
export type Person = { id: string; email: string; name: string };

const created: string[] = [];
const random = () => Math.random().toString(36).slice(2, 8);

type Options = {
  /** Acreditada en UTN (por defecto sí). */
  accredited?: boolean;
  /** Ya aceptó los términos vigentes (por defecto sí). */
  acceptedTerms?: boolean;
  teaches?: string[];
  learns?: string[];
  /** Horarios todos los días de 8 a 22 (para que siempre se le pueda pedir una clase). */
  available?: boolean;
};

/** Crea una persona de prueba directamente en la base (se borra con deleteCreatedPeople). */
export async function createPerson(name: string, options: Options = {}): Promise<Person> {
  const { accredited = true, acceptedTerms = true, teaches = [], learns = [], available = false } = options;
  const email = `e2e-${random()}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("No se creó el usuario");
  const id = data.user.id;
  created.push(id);

  await check(
    admin
      .from("profiles")
      .update({ display_name: name, role_type: "estudiante", terms_version: acceptedTerms ? LEGAL_VERSION : null })
      .eq("id", id),
  );
  if (accredited) {
    const { data: utn } = await admin.from("institutions").select("id").eq("slug", "utn").single();
    await check(
      admin.from("affiliations").insert({
        user_id: id,
        email: `e2e-${random()}@frgp.utn.edu.ar`,
        email_domain: "frgp.utn.edu.ar",
        institution_id: utn?.id,
        status: "active",
      }),
    );
  }
  for (const [slugs, direction] of [
    [teaches, "teach"],
    [learns, "learn"],
  ] as const) {
    for (const slug of slugs) {
      await check(admin.from("user_skills").insert({ user_id: id, skill_id: await skillId(slug), direction }));
    }
  }
  if (available) {
    await check(
      admin
        .from("availability_slots")
        .insert([1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ user_id: id, weekday, start_time: "08:00", end_time: "22:00" }))),
    );
  }
  return { id, email, name };
}

export async function deleteCreatedPeople(): Promise<void> {
  while (created.length > 0) {
    const id = created.pop() as string;
    await admin.auth.admin.deleteUser(id);
  }
}

export async function skillId(slug: string): Promise<string> {
  const { data, error } = await admin.from("skills").select("id").eq("slug", slug).single();
  if (error || !data) throw error ?? new Error(`No existe la habilidad ${slug}`);
  return data.id;
}

/** Una página del navegador con la sesión de la persona (sin mandar emails: código generado por admin). */
export async function signIn(browser: Browser, person: Person, viewport = { width: 1100, height: 900 }): Promise<Page> {
  const { data } = await admin.auth.admin.generateLink({ type: "magiclink", email: person.email });
  const jar: { name: string; value: string }[] = [];
  const client = createServerClient(url(), publishableKey(), {
    cookies: {
      getAll: () => [],
      setAll: (cookies) => {
        jar.push(...cookies);
      },
    },
  });
  const { error } = await client.auth.verifyOtp({ email: person.email, token: data.properties?.email_otp ?? "", type: "email" });
  if (error) throw error;
  const context = await browser.newContext({ viewport });
  await context.addCookies(jar.map((cookie) => ({ name: cookie.name, value: cookie.value, domain: "localhost", path: "/", sameSite: "Lax" })));
  return context.newPage();
}

/** Cliente de Supabase con la sesión de la persona, para preparar datos con las funciones de la base. */
export async function apiAs(person: Person): Promise<SupabaseClient> {
  const { data } = await admin.auth.admin.generateLink({ type: "magiclink", email: person.email });
  const client = createClient(url(), publishableKey(), { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.verifyOtp({ email: person.email, token: data.properties?.email_otp ?? "", type: "email" });
  if (error) throw error;
  return client;
}

export async function balance(person: Person): Promise<{ balance: number; held: number }> {
  const { data } = await admin.from("credit_accounts").select("balance_minutes, held_minutes").eq("owner_id", person.id).single();
  return { balance: data?.balance_minutes ?? 0, held: data?.held_minutes ?? 0 };
}

/** Fecha y hora de Argentina dentro de `days` días, en formato ISO con offset. */
export function argentinaTime(days: number, hour: string): string {
  const date = new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
  return `${date}T${hour}:00-03:00`;
}

async function check(query: PromiseLike<{ error: unknown }>): Promise<void> {
  const { error } = await query;
  if (error) throw error;
}
