import { admin, createPerson, deleteCreatedPeople, skillId } from "./support/people";

/**
 * Calienta Realtime antes de las pruebas. En un Supabase recién levantado, el
 * canal que lee los cambios de la base se crea con la primera suscripción y lo
 * que pasa mientras tanto se pierde (en producción ese canal ya existe). Acá se
 * espera a recibir un mensaje de punta a punta, así la prueba del chat mide
 * Realtime y no el arranque en frío.
 */
export default async function globalSetup(): Promise<void> {
  const teacher = await createPerson("Calentamiento A", { teaches: ["python"] });
  const learner = await createPerson("Calentamiento B");
  try {
    await admin.from("sessions").insert({
      teacher_id: teacher.id,
      learner_id: learner.id,
      skill_id: await skillId("python"),
      starts_at: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      duration_minutes: 60,
    });
    const { data: conversation } = await admin.from("conversations").select("id").eq("user_a", teacher.id < learner.id ? teacher.id : learner.id).single();
    if (!conversation) throw new Error("No se abrió la conversación de calentamiento.");

    let done = false;
    const received = new Promise<void>((resolve) => {
      admin
        .channel("calentamiento")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversation.id}` }, () => {
          done = true;
          resolve();
        })
        .subscribe(async (status) => {
          if (status !== "SUBSCRIBED") return;
          // Reintenta hasta que un mensaje llegue: los primeros pueden perderse mientras se crea el canal.
          for (let attempt = 0; attempt < 30 && !done; attempt++) {
            await admin.from("messages").insert({ conversation_id: conversation.id, sender_id: teacher.id, body: `calentamiento ${attempt}` });
            await new Promise((wait) => setTimeout(wait, 2000));
          }
        });
    });
    await Promise.race([
      received,
      new Promise((_, reject) => setTimeout(() => reject(new Error("Realtime no respondió en 60 s.")), 60_000)),
    ]);
  } finally {
    done = true;
    await admin.removeAllChannels();
    await deleteCreatedPeople();
  }
}
