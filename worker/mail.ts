// Correos de la cuenta (confirmar el correo y recuperar la contraseña). Salen por Brevo, con dos secretos del Worker:
// MAIL_KEY (la llave) y MAIL_FROM (el remitente comprobado en Brevo). Sin ellos, el juego no ofrece nada de esto.
export interface MailEnv {
  MAIL_KEY?: string
  MAIL_FROM?: string
  /** Otra dirección para mandarlos (solo para probar en esta computadora) */
  MAIL_API?: string
}

export const canMail = (env: MailEnv): boolean => !!env.MAIL_KEY && !!env.MAIL_FROM

export async function sendMail(env: MailEnv, to: string, subject: string, text: string): Promise<boolean> {
  if (!env.MAIL_KEY || !env.MAIL_FROM) return false
  try {
    const res = await fetch(env.MAIL_API ?? 'https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.MAIL_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: 'Darkness Survivors', email: env.MAIL_FROM }, to: [{ email: to }], subject, textContent: text }),
      signal: AbortSignal.timeout(8000),
    })
    await res.body?.cancel()
    return res.ok
  } catch {
    return false
  }
}
