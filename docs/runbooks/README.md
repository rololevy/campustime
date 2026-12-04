# Runbooks

Qué hacer cuando algo sale mal, paso a paso. Están escritos para quien opera CampusTime, con la presión del momento: primero contener, después entender.

| Situación | Runbook |
|---|---|
| Una clave se filtró, o toca cambiarla | [Rotar claves](rotar-claves.md) |
| Datos personales expuestos, accedidos o perdidos | [Incidente con datos personales](incidente-datos-personales.md) |
| El sitio no anda y Supabase dice "paused" | [Proyecto pausado](proyecto-pausado.md) |
| Hay que recuperar la base desde un backup | [Backups: cómo restaurar](../backups.md#cómo-restaurar) |
| Alguien del equipo perdió el celular con la app autenticadora | [Decisiones de producto, sección 6](../decisiones-de-producto.md#si-alguien-del-equipo-pierde-el-celular) |

## Reglas para todos los casos

- **El repositorio es público.** Nada de claves, emails ni datos de personas en issues, PRs, commits o mensajes de commit. Las notas del incidente van en un documento privado.
- **Primero contener, después investigar.** Rotar una clave o volver a un deploy anterior lleva minutos; entender qué pasó puede esperar.
- **Los logs duran poco:** un día en los registros de Supabase (plan gratuito) y muy poco en los de Vercel (plan Hobby). Si los vas a necesitar, exportalos enseguida.
- **Anotá todo con hora:** qué viste, qué hiciste y cuándo. Lo vas a necesitar para avisar y para el análisis posterior.
