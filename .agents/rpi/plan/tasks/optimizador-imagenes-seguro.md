# Plan: proteger la optimización de imágenes

## Ruta

**Delegated direct** — el usuario eligió preservar el optimizador con una acción confiable y aprobación protegida; no solicitó SDD.

## Objetivo

Evitar que código o definiciones controlados por un PR no confiable reciban credenciales de escritura, manteniendo la optimización automática de imágenes para PRs internos.

## Decisiones confirmadas

- Los autores de PRs internos no son confiables con secrets.
- Se conserva la automatización con aprobación protegida.
- Se usa una acción externa fijada a SHA, sin ejecutar scripts del checkout del PR.
- La escritura del resultado usa `GITHUB_TOKEN` de alcance mínimo, disponible solo después de la aprobación del Environment.

## Tareas

1. Cambiar el trigger de `.github/workflows/image-actions.yml` a `pull_request_target`, limitado a la rama base `main` y a cambios de imágenes.
2. Quitar el composite action local y `PBOT_GITHUB_TOKEN`; hacer checkout del SHA del PR sin persistir credenciales y ejecutar solo la acción de imágenes fijada a SHA.
3. Configurar el Environment `image-optimization` como requisito operativo: reviewers requeridos, autoaprobación del solicitante deshabilitada y rama permitida `main`.
4. Asignar solo los permisos `contents` y `pull-requests` que necesita el optimizador; pasar el input oficial `GITHUB_TOKEN`.
5. Validar YAML, permisos, referencias de acciones, diff y que no se invoque código del PR. No ejecutar el workflow ni acceder a credenciales.

## Evidencia

- Hallazgo confirmado `secrets-exposure:.github/workflows/image-actions.yml:27` en `~/security-audit-skill/yunielacosta.com/run-1/artifacts/05_findings/findings.json`.
- GitHub documenta que `pull_request_target` usa el contexto de la rama base; no se debe ejecutar código del PR con privilegios ([guía de seguridad](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target)).
- La acción fijada `calibreapp/image-actions@9d037c06280028c110ff61c433ad4dc7d33c3c43` declara el input `GITHUB_TOKEN`; la escritura se habilita solo en el job protegido después de aprobación.

## Validación y límites

- El cambio es configuración/CI; no contiene lógica de producto, por lo que TDD no aplica.
- El Environment debe existir y tener protección antes de habilitar el workflow. El repositorio no puede demostrar ni configurar esas reglas externas.
- La acción procesa bytes de imagen no confiables; la aprobación debe ocurrir antes de entregar permisos de escritura.
- Rotar `PBOT_GITHUB_TOKEN` después de aplicar el cambio, porque pudo estar disponible en ejecuciones anteriores.
- No se ejecutará un despliegue ni el workflow de imágenes.

## Estado

- Implementado localmente; pendiente configuración externa.

- El usuario autorizó reaplicar el endurecimiento del workflow.
- `.github/workflows/image-actions.yml` usa `pull_request_target` solo para la rama base `main`, hace checkout del SHA del PR sin persistir credenciales y ejecuta la acción fijada a SHA con permisos mínimos dentro del Environment.
- `actionlint -ignore SC2129 .github/workflows/image-actions.yml` pasó. El workflow no se ejecutó y no se accedió a credenciales.
- Antes de permitir una ejecución, se debe configurar y verificar el Environment `image-optimization` con reviewers requeridos, autoaprobación del solicitante deshabilitada y rama permitida `main`. También se debe rotar o revocar `PBOT_GITHUB_TOKEN` si estaba activo.
