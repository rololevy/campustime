# Decisiones de producto

Reglas acordadas que guían la implementación. Si alguna cambia, se actualiza acá en el mismo PR que la implementa.

## 1. Las sesiones son solo virtuales (2026-11-25)

Todas las sesiones son por videollamada (Meet, Zoom, Jitsi o la que elijan las personas). La plataforma no ofrece ni coordina encuentros presenciales.

**Por qué:**

- **Seguridad.** No exponemos a dos personas que no se conocen a encontrarse en un mismo lugar.
- **Menos complejidad en el MVP.** No hay lugares, sedes de encuentro ni guías de seguridad presencial que mantener.
- **Más alcance.** Se puede aprender con gente de cualquier sede o universidad.

**Implica:**

- Las sesiones no tienen campo de modalidad ni de lugar.
- Quien enseña pega el link de la videollamada al aceptar. El link solo lo ven las dos personas de esa sesión.
- La sede y la institución sirven para afinidad en el match (misma carrera o materia), no para coordinar dónde encontrarse.
- Si dos personas deciden verse en persona, lo acuerdan por su cuenta: la plataforma no lo gestiona.

## 2. El crédito se transfiere cuando se confirma la sesión, no cuando se genera el link (2026-11-25)

Generar un link no prueba que la sesión haya ocurrido. Además, la asistencia a Meet no se puede verificar desde la plataforma: la API de Google requiere Workspace.

| Momento | Qué pasa con el crédito |
|---|---|
| Quien aprende pide la sesión | Se **reserva**: deja de estar disponible, pero no se transfiere. |
| Quien enseña rechaza, la solicitud vence (48 h) o alguien cancela antes del inicio | La reserva vuelve a quien la pidió. |
| Termina el horario y **quien aprende confirma** | Se transfiere a quien enseñó. |
| **Quien enseña confirma** y quien aprende no objeta en 72 h | Se transfiere automáticamente. |
| **Nadie confirma** en 7 días | La reserva vuelve a quien la pidió. |
| Alguien dice que la sesión no ocurrió | Queda en disputa y la resuelve moderación. |

Las reseñas, los reportes y el tope de sesiones acreditadas por par de personas por semana limitan el abuso, por ejemplo marcar como hechas sesiones que nunca ocurrieron.

## 3. Parámetros del sistema de créditos (2026-11-29)

Viven en la tabla `private.settings` y se pueden ajustar con una migración, sin tocar el código.

| Parámetro | Valor inicial | Para qué sirve |
|---|---|---|
| `welcome_bonus_minutes` | 120 (2 créditos) | Bono al acreditarse, una sola vez por persona. |
| `request_expiry_hours` | 48 | Un pedido sin respuesta vence y devuelve la reserva. |
| `auto_complete_hours` | 72 | Si quien enseña confirmó y nadie objeta, se paga. |
| `abandon_days` | 7 | Si nadie confirma, la reserva vuelve a quien aprende. |
| `max_paid_sessions_per_pair_per_week` | 3 | A partir de la cuarta sesión semanal entre las mismas dos personas, se completa sin pago (antifraude). |
| `monthly_donation_limit_minutes` | 300 | Tope de donaciones por persona cada 30 días. |

Invariantes que verifican los tests: la suma de todos los saldos es cero (la cuenta `system` queda negativa por lo emitido), y lo reservado por cada persona es igual a la suma de sus sesiones abiertas como aprendiz. Si se borra una cuenta, su saldo pasa al fondo solidario.
