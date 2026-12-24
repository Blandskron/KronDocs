# ADR-008 — KronIAM como única identidad de KronDocs

**Estado:** Aprobado el 21 de diciembre de 2026 e implantado el 23 de diciembre de 2026  
**Ámbito:** Transversal (`backend/*`, `frontend/`, `scripts/database/`, `docker/`)  
**Funcionamiento vigente:** [Identidad y acceso](identidad.md)

## Contexto

El servicio interno `backend/Auth` (Django y JWT) unía cuentas, contraseñas, sesiones, empresas y permisos. Cada servicio montaba su clave pública, algunos consultaban `auth_user` y la huella de la contraseña, y los identificadores debían ser enteros. Eso impedía usar un proveedor de identidad estándar.

## Decisión

1. **KronIAM es la única autoridad de identidad.** Se retiró Auth sin periodo de convivencia: el proyecto es experimental y no tenía cuentas reales que trasladar. No existe un selector de proveedor.
2. **Datos separados.** KronIAM usa `kroniam_db`, con rol, secretos y volumen propios. KronDocs usa `documents_db`. Ninguno accede a la base del otro.
3. **KronIAM no conoce el dominio documental.** Espacios, áreas, grupos, permisos, integraciones de IA y auditoría pertenecen a WorkspaceControl. Los roles de KronIAM no conceden permisos en KronDocs.
4. **Un único punto resuelve la identidad.** Solo WorkspaceControl tiene credenciales de KronIAM, comprueba los tokens por introspección (RFC 7662) y traduce el par `(emisor, sub)` a una persona local. Los demás servicios le preguntan en cada petición.
5. **Los identificadores son texto.** `principal_id` tiene entre 1 y 128 caracteres ASCII imprimibles y ningún servicio lo convierte a entero.
6. **Acceso con aprobación.** Una persona nueva queda pendiente hasta que alguien con administración le da acceso. La excepción es el primer administrador, que se reconoce una sola vez por el correo configurado en la instalación.
7. **El emisor es la dirección pública** de KronIAM, exacta y sin barra final. La dirección interna solo se usa como transporte.

## Consecuencias

- Los servicios no guardan claves de identidad. Rotarlas en KronIAM no obliga a reiniciarlos.
- WorkspaceControl y KronIAM son necesarios para operar: si fallan, las APIs responden 503 y no conceden acceso.
- Una suspensión en KronDocs se aplica en la siguiente petición. Una suspensión en KronIAM se aplica cuando caduca el resultado de la introspección, que se conserva 30 segundos como máximo.
- Los tokens son opacos. La web no los interpreta; usa el ID Token al entrar y WorkspaceControl para los permisos.
- Al actualizar una instalación anterior se conservan las tablas `auth_*` y las personas antiguas como histórico, pero sus cuentas ya no pueden entrar.

## Volver atrás

No hay retorno automático a Auth. Para recuperarlo, restaura la copia de datos previa junto con la versión anterior del código.
