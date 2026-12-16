export const DEFAULT_LOCALE = 'es';
export const SUPPORTED_LOCALES = ['es', 'en'];
export const STORAGE_KEY = 'prosody-webchat-language';
export const CONTRAST_STORAGE_KEY = 'prosody-webchat-contrast';
export const DOCUMENT_TAGS = { en: 'en', es: 'es' };
export const DEFAULT_CONTRAST = 'default';
export const SUPPORTED_CONTRASTS = ['default', 'high'];

export const MESSAGES = {
  es: {
    'meta.indexTitle': 'Chat XMPP',
    'meta.indexDescription': 'Chat web XMPP autohospedado con Prosody y Converse.js.',
    'skip.main': 'Saltar al contenido principal',
    'chat.heading': 'Chat XMPP con Prosody y Converse.js',
    'cat.headerLabel': 'Un gato nuevo en la ciudad',
    'cat.tagline': 'Un gato nuevo en la ciudad',
    'cat.support': 'Soporte:',
    'a11y.controlsLabel': 'Accesibilidad, idioma y cuenta',
    'a11y.contrastOn': 'Alto contraste: Activo',
    'a11y.contrastOff': 'Alto contraste',
    'a11y.contrastLabelOn': 'Alto contraste: Activo — Desactivar modo de alto contraste para baja visi\u00f3n',
    'a11y.contrastLabelOff': 'Alto contraste — Activar modo de alto contraste para baja visi\u00f3n',
    'a11y.contrastAnnounceOn': 'Modo de alto contraste activado.',
    'a11y.contrastAnnounceOff': 'Modo de alto contraste desactivado.',
    'lang.switchText': 'EN',
    'lang.switchLabel': 'EN — Cambiar idioma a ingl\u00e9s',
    'lang.switchedAnnouncement': 'Idioma cambiado a espa\u00f1ol.',
    'nav.account': 'Crear cuenta',
    'nav.accountLabel': 'Crear cuenta — Ir al portal de registro XMPP',
    'converse.loginInfoLabel': 'Información sobre el inicio de sesión XMPP',
    'welcome.title': 'Gracias por ayudar a construir xmpp.lat',
    'welcome.message': 'Queremos extender un enorme agradecimiento a todas las personas que participaron y ayudaron a hacer posible www.xmpp.lat: un espacio de comunicación seguro creado para nuestra región. Esta iniciativa no habría sido posible sin el generoso apoyo de quienes colaboran con el proyecto:',
    'welcome.bashrack': 'por donar la infraestructura VPS que aloja nuestros servicios.',
    'welcome.defcon': 'por liderar el desarrollo de la plataforma.',
    'welcome.defconradio': 'por su valiosa colaboración en privacidad y repositorios públicos.',
    'welcome.status': 'Estamos ajustando y adaptando el servidor para mejorar sus controles de privacidad y seguridad. Gracias por formar parte de esta comunidad y ayudarnos a construir un entorno digital más seguro.',
    'welcome.privacyTitle': 'Tu privacidad, explicada',
    'welcome.privacyBody': 'Tu conexión está cifrada durante el viaje entre tu dispositivo y xmpp.lat. En conversaciones compatibles, OMEMO también cifra el contenido de extremo a extremo de forma predeterminada: solo las personas de la conversación pueden leerlo. El servidor necesita mantener tu cuenta, una versión protegida de tu contraseña, tus contactos, salas y claves públicas de cifrado; también procesa temporalmente direcciones, fechas, participantes, direcciones IP y archivos. No guardamos un historial de mensajes, y los archivos compartidos se eliminan después de 7 días. Estamos trabajando para avisar con más claridad cuando el cifrado no pueda activarse y para facilitar la verificación de contactos. Si aparece la opción de cifrado desactivada, no compartas información sensible.',
    'welcome.donationTitle': 'Apoya el proyecto',
    'welcome.donationHint': 'Escanea o usa la dirección Bitcoin:',
    'welcome.donationQrAlt': 'Código QR para donar Bitcoin a xmpp.lat',
    'welcome.donationLinkLabel': 'Donar Bitcoin a xmpp.lat',
    'welcome.closeLabel': 'Cerrar aviso de bienvenida',
    'noscript.heading': 'Se requiere JavaScript',
    'noscript.body': 'Activa JavaScript en tu navegador para conectarte al servidor XMPP con Converse.js.',
    'notice.defaultHeading': 'Estado del cliente XMPP',
    'err.bundleMissingTitle': 'Falta el paquete de Converse.js',
    'err.bundleMissingBody': 'Ejecuta el script de descarga verificada en el servidor (o el paso de CI en GitHub Pages) para instalar Converse.js en web/vendor/converse/ y vuelve a cargar esta p\u00e1gina.',
    'err.configInvalidTitle': 'Configuraci\u00f3n del cliente no v\u00e1lida',
    'err.configInvalidFallback': 'Revisa web/config.js y recarga la p\u00e1gina.',
    'err.startFailedTitle': 'No se pudo iniciar Converse.js',
    'err.startFailedFallback': 'Error inesperado al inicializar el cliente.',

    'account.title': 'Portal de cuentas \u2014 Chat XMPP',
    'account.description': 'Crea una cuenta, verifica tu correo, reclama tu identificador XMPP o rota tu contrase\u00f1a de aplicaci\u00f3n.',
    'account.heading': 'Portal de cuentas',
    'account.subtitle': 'Registro autoservicio y gesti\u00f3n de identidad XMPP',
    'account.backToChat': 'Volver al chat',
    'account.configMissingTitle': 'Portal de cuentas sin configurar',
    'account.configMissingPrefix': 'Agrega tu configuraci\u00f3n p\u00fablica del SDK web de Firebase en ',
    'account.configMissingMid': ' bajo ',
    'account.configMissingMid2': ' y aseg\u00farate de que ',
    'account.configMissingSuffix': ' est\u00e9 en ejecuci\u00f3n. Consulta ',
    'account.configMissingEnd': ' y la configuración de despliegue privada para completar la lista.',
    'account.tabsLabel': 'Modo de acceso a la cuenta',
    'account.tabSignIn': 'Iniciar sesi\u00f3n',
    'account.tabSignUp': 'Crear cuenta',
    'account.emailLabel': 'Correo electr\u00f3nico',
    'account.emailPlaceholder': 'tu@ejemplo.com',
    'account.passwordLabel': 'Contrase\u00f1a',
    'account.passwordPlaceholder': 'M\u00ednimo 8 caracteres',
    'account.submitSignIn': 'Iniciar sesi\u00f3n',
    'account.submitSignUp': 'Crear cuenta',
    'account.orDivider': 'o',
    'account.googleBtn': 'Continuar con Google',
    'account.forgotSummary': '\u00bfOlvidaste la contrase\u00f1a de tu cuenta web?',
    'account.resetHintPrefix': 'Esto restablece ',
    'account.resetHintStrong': '\u00fanicamente tu acceso al portal web con Firebase',
    'account.resetHintMid': '. ',
    'account.resetHintEm': 'No',
    'account.resetHintSuffix': ' cambia una contrase\u00f1a XMPP ya emitida. Para cambiar tu contrase\u00f1a de chat XMPP, inicia sesi\u00f3n y r\u00f3tala aqu\u00ed.',
    'account.resetEmailLabel': 'Correo de la cuenta',
    'account.sendResetBtn': 'Enviar enlace de restablecimiento',
    'account.signOutBtn': 'Cerrar sesi\u00f3n',
    'account.verifyTitle': 'Verifica tu correo',
    'account.verifyBody': 'Antes de reclamar un identificador de chat, confirma tu correo electr\u00f3nico usando el enlace enviado mediante Resend.',
    'account.sendVerifyBtn': 'Enviar correo de verificaci\u00f3n',
    'account.refreshVerifyBtn': 'Ya verifiqu\u00e9 \u2014 actualizar estado',
    'account.claimTitle': 'Reclama tu identificador XMPP permanente',
    'account.claimHintPrefix': 'De 3 a 32 caracteres: letras min\u00fasculas, d\u00edgitos, ',
    'account.claimHintSuffix': ' (debe comenzar y terminar con una letra o un d\u00edgito). Los identificadores son permanentes y siguen vinculados a tu cuenta incluso si cambias de correo.',
    'account.handleLabel': 'Identificador',
    'account.handlePlaceholder': 'alicia',
    'account.claimBtn': 'Reclamar identificador y generar contrase\u00f1a',
    'account.activeTitle': 'Tu identidad XMPP',
    'account.jidLabel': 'Direcci\u00f3n de chat (JID)',
    'account.activeHint': 'Tu contrase\u00f1a XMPP nunca se guarda en texto plano. Si la pierdes o quieres revocar el acceso de un dispositivo anterior, genera una nueva abajo.',
    'account.activeWarning': 'Rotar tu contrase\u00f1a XMPP desconecta de inmediato todos los dem\u00e1s navegadores, tel\u00e9fonos y clientes de escritorio.',
    'account.openChatBtn': 'Abrir chat',
    'account.rotateBtn': 'Rotar contrase\u00f1a XMPP',
    'account.deleteBtn': 'Eliminar mi cuenta',
    'account.deleteTitle': 'Eliminar permanentemente tu cuenta',
    'account.deleteWarning': 'Se eliminar\u00e1 tu cuenta web, tu cuenta XMPP y todos sus datos de servidor. Tu identificador XMPP quedar\u00e1 permanentemente reservado y no podr\u00e1 reutilizarse.',
    'account.deleteBackupNote': 'Las copias antiguas cifradas se retirar\u00e1n mediante el siguiente ciclo de limpieza de respaldos. No se conservar\u00e1 una copia activa de tu cuenta.',
    'account.deletePasswordLabel': 'Contrase\u00f1a actual de la cuenta web',
    'account.deleteJidLabel': 'Escribe tu direcci\u00f3n XMPP para confirmar',
    'account.deleteConfirmLabel': 'Entiendo que esta acci\u00f3n es permanente.',
    'account.deleteCancelBtn': 'Cancelar',
    'account.deleteConfirmBtn': 'Eliminar cuenta permanentemente',
    'account.pendingTitle': 'Reserva de identificador pendiente',
    'account.pendingBodyPrefix': 'La reserva de tu identificador (',
    'account.pendingBodySuffix': ') est\u00e1 pendiente de completarse. Intenta actualizar en unos instantes o contacta a una persona administradora.',
    'account.revokedTitle': 'Cuenta revocada',
    'account.revokedBodyPrefix': 'Esta cuenta XMPP (',
    'account.revokedBodySuffix': ') ha sido revocada permanentemente. Los identificadores revocados no pueden volver a reclamarse.',
    'account.secretTitle': 'Guarda tu contrase\u00f1a XMPP (se muestra una sola vez)',
    'account.secretHint': 'Copia esta contrase\u00f1a en tu gestor si tambi\u00e9n usas aplicaciones nativas (Conversations, Monal, Dino, Gajim). No volver\u00e1 a mostrarse cuando la limpies de la pantalla.',
    'account.secretJidLabel': 'JID',
    'account.secretPasswordLabel': 'Contrase\u00f1a de aplicaci\u00f3n XMPP',
    'account.copyBtn': 'Copiar',
    'account.openChatHandoffBtn': 'Abrir chat en este navegador',
    'account.clearSecretBtn': 'Limpiar de la pantalla',

    'account.errAuthBridge': 'URL authBridgeUrl no v\u00e1lida.',
    'account.errFirestore': 'No se pudo cargar tu registro de cuenta desde Firestore.',
    'account.errInvalidCredentialsInput': 'Ingresa un correo v\u00e1lido y una contrase\u00f1a.',
    'account.errDeleteConfirmation': 'Confirma que entiendes que la eliminaci\u00f3n es permanente.',
    'account.errDeleteJidMismatch': 'La direcci\u00f3n XMPP no coincide.',
    'account.errDeleteReauth': 'Ingresa tu contrase\u00f1a actual para confirmar la eliminaci\u00f3n.',
    'account.msgCreatedVerifySent': 'Cuenta creada. Se envi\u00f3 el correo de verificaci\u00f3n mediante Resend.',
    'account.msgCreatedEmailFailed': 'Cuenta creada, pero fall\u00f3 el env\u00edo del correo: {reason}',
    'account.msgCreatedTurnstile': 'Cuenta creada. Completa la verificaci\u00f3n de seguridad abajo para enviar el correo.',
    'account.errEnterResetEmail': 'Ingresa el correo electr\u00f3nico de tu cuenta web.',
    'account.msgResetSent': 'Si la cuenta existe, se ha enviado un enlace de restablecimiento.',
    'account.msgVerifySent': 'Correo de verificaci\u00f3n enviado.',
    'account.msgNotVerifiedYet': 'El correo a\u00fan no est\u00e1 verificado. Revisa tu bandeja de entrada y spam.',
    'account.msgHandleClaimed': '\u00a1Identificador reclamado! Guarda tu contrase\u00f1a \u00fanica XMPP abajo.',
    'account.msgPasswordRotated': 'Nueva contrase\u00f1a XMPP generada. Se cerr\u00f3 la sesi\u00f3n en los dem\u00e1s dispositivos.',
    'account.msgAccountDeleted': 'Tu cuenta fue eliminada. La limpieza de respaldos antiguos qued\u00f3 programada.',
    'account.msgCopied': 'Copiado al portapapeles.',
    'account.msgCopyFallback': 'Selecciona y copia el campo resaltado.',
    'account.errHandoffFallback': 'Copia tu contrase\u00f1a arriba e inicia sesi\u00f3n en la p\u00e1gina del chat.',
    'account.msgCleared': 'Eliminado de la pantalla.',
    'account.errEmailInUse': 'Ya existe una cuenta con ese correo electr\u00f3nico.',
    'account.errInvalidCredential': 'Correo electr\u00f3nico o contrase\u00f1a incorrectos.',
    'account.errWeakPassword': 'La contrase\u00f1a debe tener al menos 6 caracteres (se recomiendan 8 o m\u00e1s).',
    'account.errPopupClosed': 'Se cerr\u00f3 la ventana emergente de acceso con Google.',
    'account.errUserDisabled': 'Esta cuenta ha sido deshabilitada.',
    'account.errGeneric': 'La solicitud fall\u00f3.',
    'account.errHttpStatus': 'La solicitud fall\u00f3 ({status}).',
  },
  en: {
    'meta.indexTitle': 'XMPP Chat',
    'meta.indexDescription': 'Self-hosted XMPP web chat powered by Prosody and Converse.js.',
    'skip.main': 'Skip to main content',
    'chat.heading': 'XMPP Chat powered by Prosody and Converse.js',
    'cat.headerLabel': 'a new cat in town',
    'cat.tagline': 'a new cat in town',
    'cat.support': 'Support:',
    'a11y.controlsLabel': 'Accessibility, language, and account',
    'a11y.contrastOn': 'High contrast: On',
    'a11y.contrastOff': 'High contrast',
    'a11y.contrastLabelOn': 'High contrast: On — Turn off high-contrast mode for low vision',
    'a11y.contrastLabelOff': 'High contrast — Turn on high-contrast mode for low vision',
    'a11y.contrastAnnounceOn': 'High-contrast mode enabled.',
    'a11y.contrastAnnounceOff': 'High-contrast mode disabled.',
    'lang.switchText': 'ES',
    'lang.switchLabel': 'ES — Switch language to Spanish',
    'lang.switchedAnnouncement': 'Language switched to English.',
    'nav.account': 'Create account',
    'nav.accountLabel': 'Create account — Open XMPP registration portal',
    'converse.loginInfoLabel': 'XMPP sign-in information',
    'welcome.title': 'Thank you for helping build xmpp.lat',
    'welcome.message': 'We want to extend a huge thank you to everyone who participated and helped make www.xmpp.lat possible—a secure communication space built for our region. This initiative would not have been possible without the generous support of our collaborators:',
    'welcome.bashrack': 'for donating the VPS infrastructure to host our services.',
    'welcome.defcon': 'for leading the development of the platform.',
    'welcome.defconradio': 'for their valuable collaboration on privacy and public repositories.',
    'welcome.status': 'We are currently fine-tuning and adapting the server to improve its privacy and security controls. Thank you for being part of this community and helping us build a safer digital space.',
    'welcome.privacyTitle': 'Your privacy, explained',
    'welcome.privacyBody': 'Your connection is encrypted while traveling between your device and xmpp.lat. In supported conversations, OMEMO also enables end-to-end encryption by default, so only the people in the conversation can read the content. The server must keep your account, a protected version of your password, contacts, rooms, and public encryption keys; it also temporarily processes addresses, timestamps, participants, IP addresses, and files. We do not keep a message history, and shared files are deleted after 7 days. We are working on clearer warnings when encryption cannot be enabled and easier contact verification. If encryption is shown as off, do not share sensitive information.',
    'welcome.donationTitle': 'Support the project',
    'welcome.donationHint': 'Scan or use the Bitcoin address:',
    'welcome.donationQrAlt': 'QR code for donating Bitcoin to xmpp.lat',
    'welcome.donationLinkLabel': 'Donate Bitcoin to xmpp.lat',
    'welcome.closeLabel': 'Close welcome notice',
    'noscript.heading': 'JavaScript required',
    'noscript.body': 'Enable JavaScript in your browser to connect to the XMPP server with Converse.js.',
    'notice.defaultHeading': 'XMPP client status',
    'err.bundleMissingTitle': 'Converse.js bundle not installed',
    'err.bundleMissingBody': 'Run the pinned release fetcher on your host (or CI step for GitHub Pages) to download and verify Converse.js into web/vendor/converse/, then reload this page.',
    'err.configInvalidTitle': 'Invalid client configuration',
    'err.configInvalidFallback': 'Check web/config.js and reload.',
    'err.startFailedTitle': 'Failed to start Converse.js',
    'err.startFailedFallback': 'Unexpected initialization error.',

    'account.title': 'Account Portal \u2014 XMPP Chat',
    'account.description': 'Create an account, verify your email, claim your XMPP handle, or rotate your chat app-password.',
    'account.heading': 'Account Portal',
    'account.subtitle': 'Self-service signup and XMPP handle management',
    'account.backToChat': 'Back to chat',
    'account.configMissingTitle': 'Account portal not configured',
    'account.configMissingPrefix': 'Add your public Firebase Web SDK configuration to ',
    'account.configMissingMid': ' under ',
    'account.configMissingMid2': ' and ensure ',
    'account.configMissingSuffix': ' is running. See ',
    'account.configMissingEnd': ' and the private deployment configuration to complete the checklist.',
    'account.tabsLabel': 'Account access mode',
    'account.tabSignIn': 'Sign in',
    'account.tabSignUp': 'Create account',
    'account.emailLabel': 'Email',
    'account.emailPlaceholder': 'you@example.com',
    'account.passwordLabel': 'Password',
    'account.passwordPlaceholder': 'At least 8 characters',
    'account.submitSignIn': 'Sign in',
    'account.submitSignUp': 'Create account',
    'account.orDivider': 'or',
    'account.googleBtn': 'Continue with Google',
    'account.forgotSummary': 'Forgot web account password?',
    'account.resetHintPrefix': 'This resets your ',
    'account.resetHintStrong': 'Firebase web portal login only',
    'account.resetHintMid': '. It does ',
    'account.resetHintEm': 'not',
    'account.resetHintSuffix': ' change an already-issued XMPP chat app-password. To change your XMPP password, sign in and rotate it here.',
    'account.resetEmailLabel': 'Account email',
    'account.sendResetBtn': 'Send reset link',
    'account.signOutBtn': 'Sign out',
    'account.verifyTitle': 'Verify your email',
    'account.verifyBody': 'Before claiming a chat handle, confirm your email address using the link we send via Resend.',
    'account.sendVerifyBtn': 'Send verification email',
    'account.refreshVerifyBtn': 'I verified \u2014 refresh status',
    'account.claimTitle': 'Claim your permanent XMPP handle',
    'account.claimHintPrefix': '3\u201332 characters: lowercase letters, digits, ',
    'account.claimHintSuffix': ' (must start and end with a letter or digit). Handles are permanent and remain tied to your account even if your email address changes.',
    'account.handleLabel': 'Handle',
    'account.handlePlaceholder': 'alice',
    'account.claimBtn': 'Claim handle & generate password',
    'account.activeTitle': 'Your XMPP identity',
    'account.jidLabel': 'Chat address (JID)',
    'account.activeHint': 'Your XMPP app-password is never stored in plain text. If you lose it or want to revoke access on an old device, generate a new one below.',
    'account.activeWarning': 'Rotating your XMPP password immediately disconnects all other signed-in browsers, phones, and desktop apps.',
    'account.openChatBtn': 'Open chat',
    'account.rotateBtn': 'Rotate XMPP password',
    'account.deleteBtn': 'Delete my account',
    'account.deleteTitle': 'Permanently delete your account',
    'account.deleteWarning': 'Your web account, XMPP account, and all live server-side account data will be deleted. Your XMPP handle will remain permanently reserved and cannot be reused.',
    'account.deleteBackupNote': 'Older encrypted backups will be retired on the next backup cleanup cycle. No active backup copy of your account will be retained.',
    'account.deletePasswordLabel': 'Current web account password',
    'account.deleteJidLabel': 'Type your XMPP address to confirm',
    'account.deleteConfirmLabel': 'I understand this action is permanent.',
    'account.deleteCancelBtn': 'Cancel',
    'account.deleteConfirmBtn': 'Permanently delete account',
    'account.pendingTitle': 'Handle reservation pending',
    'account.pendingBodyPrefix': 'Your handle reservation (',
    'account.pendingBodySuffix': ') is awaiting completion. Please try refreshing shortly or contact a community admin.',
    'account.revokedTitle': 'Account revoked',
    'account.revokedBodyPrefix': 'This XMPP account (',
    'account.revokedBodySuffix': ') has been permanently revoked. Revoked handles cannot be re-claimed.',
    'account.secretTitle': 'Save your XMPP app-password (shown once)',
    'account.secretHint': 'Copy this password into a password manager if you also sign in from native XMPP apps (Conversations, Monal, Dino, Gajim). It cannot be displayed again once cleared.',
    'account.secretJidLabel': 'JID',
    'account.secretPasswordLabel': 'XMPP app-password',
    'account.copyBtn': 'Copy',
    'account.openChatHandoffBtn': 'Open chat in this browser',
    'account.clearSecretBtn': 'Clear from screen',

    'account.errAuthBridge': 'Invalid authBridgeUrl.',
    'account.errFirestore': 'Could not load your account record from Firestore.',
    'account.errInvalidCredentialsInput': 'Enter a valid email and password.',
    'account.errDeleteConfirmation': 'Confirm that you understand deletion is permanent.',
    'account.errDeleteJidMismatch': 'The XMPP address does not match.',
    'account.errDeleteReauth': 'Enter your current password to confirm deletion.',
    'account.msgCreatedVerifySent': 'Account created. Verification email sent via Resend.',
    'account.msgCreatedEmailFailed': 'Account created, but sending the email failed: {reason}',
    'account.msgCreatedTurnstile': 'Account created. Complete the challenge below to send your verification email.',
    'account.errEnterResetEmail': 'Enter the email address for your web account.',
    'account.msgResetSent': 'If an account exists, a reset link has been sent.',
    'account.msgVerifySent': 'Verification email sent.',
    'account.msgNotVerifiedYet': 'Email is not verified yet. Check your inbox and spam folder.',
    'account.msgHandleClaimed': 'Handle claimed! Save your one-time XMPP app-password below.',
    'account.msgPasswordRotated': 'New XMPP app-password generated. Other devices have been signed out.',
    'account.msgAccountDeleted': 'Your account was deleted. Older backup cleanup is now scheduled.',
    'account.msgCopied': 'Copied to clipboard.',
    'account.msgCopyFallback': 'Select and copy the highlighted field.',
    'account.errHandoffFallback': 'Copy your password above and sign in on the chat page.',
    'account.msgCleared': 'Cleared from screen.',
    'account.errEmailInUse': 'An account with that email already exists.',
    'account.errInvalidCredential': 'Invalid email or password.',
    'account.errWeakPassword': 'Password must be at least 6 characters (8+ recommended).',
    'account.errPopupClosed': 'Google sign-in popup was closed.',
    'account.errUserDisabled': 'This account has been disabled.',
    'account.errGeneric': 'Request failed.',
    'account.errHttpStatus': 'Request failed ({status}).',
  },
};

export const INDEX_BINDINGS = [
  { selector: 'title', text: 'meta.indexTitle' },
  { selector: 'meta[name="description"]', attrs: { content: 'meta.indexDescription' } },
  { selector: '.skip-link', text: 'skip.main' },
  { selector: '#mainHeading', text: 'chat.heading' },
  { selector: '.cat-banner', attrs: { 'aria-label': 'cat.headerLabel' } },
  { selector: '.cat-tagline', text: 'cat.tagline' },
  { selector: '.cat-support-label', text: 'cat.support' },
  { selector: '.top-actions', attrs: { 'aria-label': 'a11y.controlsLabel' } },
  { selector: '#langToggleBtn', text: 'lang.switchText', attrs: { 'aria-label': 'lang.switchLabel' } },
  { selector: '#accountLink [data-control-label="account"]', text: 'nav.account' },
  { selector: '#accountLink', attrs: { 'aria-label': 'nav.accountLabel' } },
  { selector: '#welcomeTitle', text: 'welcome.title' },
  { selector: '#welcomeMessage', text: 'welcome.message' },
  { selector: '#welcomeBashrack', text: 'welcome.bashrack' },
  { selector: '#welcomeDefcon', text: 'welcome.defcon' },
  { selector: '#welcomeDefconradio', text: 'welcome.defconradio' },
  { selector: '#welcomeStatus', text: 'welcome.status' },
  { selector: '#welcomePrivacyTitle', text: 'welcome.privacyTitle' },
  { selector: '#welcomePrivacyBody', text: 'welcome.privacyBody' },
  { selector: '#donationTitle', text: 'welcome.donationTitle' },
  { selector: '#donationHint', text: 'welcome.donationHint' },
  { selector: '#donationQr', attrs: { alt: 'welcome.donationQrAlt' } },
  { selector: '.donation-qr-link', attrs: { 'aria-label': 'welcome.donationLinkLabel' } },
  { selector: '#dismissWelcomeBtn', attrs: { 'aria-label': 'welcome.closeLabel' } },
];

export const ACCOUNT_BINDINGS = [
  { selector: 'title', text: 'account.title' },
  { selector: 'meta[name="description"]', attrs: { content: 'account.description' } },
  { selector: '.skip-link', text: 'skip.main' },
  { selector: '.top-actions', attrs: { 'aria-label': 'a11y.controlsLabel' } },
  { selector: '#langToggleBtn', text: 'lang.switchText', attrs: { 'aria-label': 'lang.switchLabel' } },
  { selector: '[data-i18n="account.heading"]', text: 'account.heading' },
  { selector: '[data-i18n="account.subtitle"]', text: 'account.subtitle' },
  { selector: '[data-i18n="account.backToChat"]', text: 'account.backToChat' },
  { selector: '[data-i18n="account.configMissingTitle"]', text: 'account.configMissingTitle' },
  { selector: '[data-i18n="account.configMissingPrefix"]', text: 'account.configMissingPrefix' },
  { selector: '[data-i18n="account.configMissingMid"]', text: 'account.configMissingMid' },
  { selector: '[data-i18n="account.configMissingMid2"]', text: 'account.configMissingMid2' },
  { selector: '[data-i18n="account.configMissingSuffix"]', text: 'account.configMissingSuffix' },
  { selector: '[data-i18n="account.configMissingEnd"]', text: 'account.configMissingEnd' },
  { selector: '.tabs', attrs: { 'aria-label': 'account.tabsLabel' } },
  { selector: '#tabSignIn', text: 'account.tabSignIn' },
  { selector: '#tabSignUp', text: 'account.tabSignUp' },
  { selector: '[data-i18n="account.emailLabel"]', text: 'account.emailLabel' },
  { selector: '#emailInput', attrs: { placeholder: 'account.emailPlaceholder' } },
  { selector: '[data-i18n="account.passwordLabel"]', text: 'account.passwordLabel' },
  { selector: '#passwordInput', attrs: { placeholder: 'account.passwordPlaceholder' } },
  { selector: '[data-i18n="account.orDivider"]', text: 'account.orDivider' },
  { selector: '#googleBtn', text: 'account.googleBtn' },
  { selector: '[data-i18n="account.forgotSummary"]', text: 'account.forgotSummary' },
  { selector: '[data-i18n="account.resetHintPrefix"]', text: 'account.resetHintPrefix' },
  { selector: '[data-i18n="account.resetHintStrong"]', text: 'account.resetHintStrong' },
  { selector: '[data-i18n="account.resetHintMid"]', text: 'account.resetHintMid' },
  { selector: '[data-i18n="account.resetHintEm"]', text: 'account.resetHintEm' },
  { selector: '[data-i18n="account.resetHintSuffix"]', text: 'account.resetHintSuffix' },
  { selector: '[data-i18n="account.resetEmailLabel"]', text: 'account.resetEmailLabel' },
  { selector: '#resetEmailInput', attrs: { placeholder: 'account.emailPlaceholder' } },
  { selector: '[data-i18n="account.sendResetBtn"]', text: 'account.sendResetBtn' },
  { selector: '#signOutBtn', text: 'account.signOutBtn' },
  { selector: '[data-i18n="account.verifyTitle"]', text: 'account.verifyTitle' },
  { selector: '[data-i18n="account.verifyBody"]', text: 'account.verifyBody' },
  { selector: '#sendVerifyBtn', text: 'account.sendVerifyBtn' },
  { selector: '#refreshVerifyBtn', text: 'account.refreshVerifyBtn' },
  { selector: '[data-i18n="account.claimTitle"]', text: 'account.claimTitle' },
  { selector: '[data-i18n="account.claimHintPrefix"]', text: 'account.claimHintPrefix' },
  { selector: '[data-i18n="account.claimHintSuffix"]', text: 'account.claimHintSuffix' },
  { selector: '[data-i18n="account.handleLabel"]', text: 'account.handleLabel' },
  { selector: '#handleInput', attrs: { placeholder: 'account.handlePlaceholder' } },
  { selector: '#claimBtn', text: 'account.claimBtn' },
  { selector: '[data-i18n="account.activeTitle"]', text: 'account.activeTitle' },
  { selector: '[data-i18n="account.jidLabel"]', text: 'account.jidLabel' },
  { selector: '[data-i18n="account.activeHint"]', text: 'account.activeHint' },
  { selector: '[data-i18n="account.activeWarning"]', text: 'account.activeWarning' },
  { selector: '[data-i18n="account.openChatBtn"]', text: 'account.openChatBtn' },
  { selector: '#rotateBtn', text: 'account.rotateBtn' },
  { selector: '[data-i18n="account.pendingTitle"]', text: 'account.pendingTitle' },
  { selector: '[data-i18n="account.pendingBodyPrefix"]', text: 'account.pendingBodyPrefix' },
  { selector: '[data-i18n="account.pendingBodySuffix"]', text: 'account.pendingBodySuffix' },
  { selector: '[data-i18n="account.revokedTitle"]', text: 'account.revokedTitle' },
  { selector: '[data-i18n="account.revokedBodyPrefix"]', text: 'account.revokedBodyPrefix' },
  { selector: '[data-i18n="account.revokedBodySuffix"]', text: 'account.revokedBodySuffix' },
  { selector: '[data-i18n="account.secretTitle"]', text: 'account.secretTitle' },
  { selector: '[data-i18n="account.secretHint"]', text: 'account.secretHint' },
  { selector: '[data-i18n="account.secretJidLabel"]', text: 'account.secretJidLabel' },
  { selector: '[data-i18n="account.secretPasswordLabel"]', text: 'account.secretPasswordLabel' },
  { selector: '#openChatHandoffBtn', text: 'account.openChatHandoffBtn' },
  { selector: '[data-copy]', text: 'account.copyBtn' },
  { selector: '#clearSecretBtn', text: 'account.clearSecretBtn' },
  { selector: '#deleteAccountBtn', text: 'account.deleteBtn' },
  { selector: '#deleteAccountTitle', text: 'account.deleteTitle' },
  { selector: '[data-i18n="account.deleteWarning"]', text: 'account.deleteWarning' },
  { selector: '[data-i18n="account.deleteBackupNote"]', text: 'account.deleteBackupNote' },
  { selector: '[data-i18n="account.deletePasswordLabel"]', text: 'account.deletePasswordLabel' },
  { selector: '[data-i18n="account.deleteJidLabel"]', text: 'account.deleteJidLabel' },
  { selector: '[data-i18n="account.deleteConfirmLabel"]', text: 'account.deleteConfirmLabel' },
  { selector: '#cancelDeleteBtn', text: 'account.deleteCancelBtn' },
  { selector: '#confirmDeleteBtn', text: 'account.deleteConfirmBtn' },
];

export function normalizeLocale(value) {
  if (typeof value !== 'string') return null;
  const base = value.trim().toLowerCase().split(/[-_]/)[0];
  return SUPPORTED_LOCALES.includes(base) ? base : null;
}

export function interpolate(template, vars) {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
  );
}

export function translate(key, locale = DEFAULT_LOCALE, vars, onMissing) {
  const target = normalizeLocale(locale) || DEFAULT_LOCALE;
  const table = MESSAGES[target] || {};
  let value = table[key];
  if (typeof value !== 'string' || value === '') {
    if (typeof onMissing === 'function') onMissing(key, target);
    value = MESSAGES[DEFAULT_LOCALE][key];
    if (typeof value !== 'string') return key;
  }
  return interpolate(value, vars);
}

export function findMismatchedMessageKeys() {
  const baseKeys = new Set(Object.keys(MESSAGES[DEFAULT_LOCALE]));
  const mismatches = [];
  for (const locale of SUPPORTED_LOCALES) {
    const keys = new Set(Object.keys(MESSAGES[locale] || {}));
    for (const k of baseKeys) {
      if (!keys.has(k)) mismatches.push(`${locale}:missing:${k}`);
    }
    for (const k of keys) {
      if (!baseKeys.has(k)) mismatches.push(`${locale}:extra:${k}`);
    }
  }
  return mismatches;
}

export function findMissingBindingKeys(locale, bindings = INDEX_BINDINGS) {
  const target = normalizeLocale(locale);
  if (!target) return [];
  const missing = new Set();
  for (const binding of bindings) {
    if (binding.text && !MESSAGES[target][binding.text]) missing.add(binding.text);
    if (binding.attrs) {
      for (const key of Object.values(binding.attrs)) {
        if (!MESSAGES[target][key]) missing.add(key);
      }
    }
  }
  return [...missing];
}

export function resolveLocalePreference({ search = '', stored = null, browserLanguages = [] } = {}) {
  let queryLocale = null;
  try {
    queryLocale = normalizeLocale(new URLSearchParams(search).get('lang'));
  } catch {
    queryLocale = null;
  }
  const storedLocale = normalizeLocale(stored);
  let browserLocale = null;
  for (const tag of browserLanguages) {
    const normalized = normalizeLocale(tag);
    if (normalized) {
      browserLocale = normalized;
      break;
    }
  }
  return {
    locale: queryLocale || storedLocale || browserLocale || DEFAULT_LOCALE,
    shouldPersist: Boolean(queryLocale || storedLocale),
  };
}

export function normalizeContrast(value) {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().toLowerCase();
  return SUPPORTED_CONTRASTS.includes(cleaned) ? cleaned : null;
}

export function resolveContrastPreference({ stored = null, prefersMore = false } = {}) {
  const storedContrast = normalizeContrast(stored);
  if (storedContrast) {
    return { contrast: storedContrast, shouldPersist: true };
  }
  return {
    contrast: prefersMore ? 'high' : DEFAULT_CONTRAST,
    shouldPersist: false,
  };
}

export function applyBindings(doc, bindings, locale, warnMissing) {
  for (const binding of bindings) {
    const elements = doc.querySelectorAll(binding.selector);
    if (!elements.length) continue;
    for (const el of elements) {
      if (binding.text) {
        el.textContent = translate(binding.text, locale, undefined, warnMissing);
      }
      if (binding.attrs) {
        for (const [attribute, key] of Object.entries(binding.attrs)) {
          el.setAttribute(attribute, translate(key, locale, undefined, warnMissing));
        }
      }
    }
  }
}

export function initI18n(win = window, doc = document, options = {}) {
  const bindings = Array.isArray(options.bindings) ? options.bindings : INDEX_BINDINGS;
  const state = { locale: DEFAULT_LOCALE };
  const listeners = new Set();
  const warned = new Set();

  function warnMissing(key, locale) {
    const id = `${locale}:${key}`;
    if (warned.has(id)) return;
    warned.add(id);
    console.warn(`[i18n] missing "${key}" for "${locale}" — falling back to "${DEFAULT_LOCALE}"`);
  }

  function readStored() {
    try {
      return win.localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  function writeStored(locale) {
    try {
      win.localStorage.setItem(STORAGE_KEY, locale);
    } catch (err) {
      console.warn('[i18n] could not save the language preference:', err);
    }
  }

  function browserLanguages() {
    const nav = win.navigator;
    if (!nav) return [];
    return Array.isArray(nav.languages) && nav.languages.length ? nav.languages : [nav.language];
  }

  function resolveInitialLocale() {
    return resolveLocalePreference({
      search: win.location?.search || '',
      stored: readStored(),
      browserLanguages: browserLanguages(),
    }).locale;
  }

  function apply() {
    applyBindings(doc, bindings, state.locale, warnMissing);
    for (const el of doc.querySelectorAll('[data-i18n-dyn]')) {
      const key = el.getAttribute('data-i18n-dyn');
      if (key) el.textContent = translate(key, state.locale, undefined, warnMissing);
    }
  }

  function setLocale(locale, setOptions) {
    const target = normalizeLocale(locale);
    if (!target) return state.locale;
    const changed = target !== state.locale;
    state.locale = target;
    if (doc?.documentElement) {
      doc.documentElement.lang = DOCUMENT_TAGS[target] || target;
    }
    apply();
    if (setOptions && setOptions.persist) writeStored(target);
    for (const listener of listeners) {
      try {
        listener(target, changed);
      } catch (err) {
        console.warn('[i18n] listener failed:', err);
      }
    }
    return state.locale;
  }

  function onChange(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  const api = {
    locales: SUPPORTED_LOCALES.slice(),
    defaultLocale: DEFAULT_LOCALE,
    storageKey: STORAGE_KEY,
    getLocale: () => state.locale,
    setLocale,
    t: (key, vars) => translate(key, state.locale, vars, warnMissing),
    apply,
    resolveInitialLocale,
    onChange,
  };

  win.PROSODY_I18N = api;

  const initial = resolveLocalePreference({
    search: win.location?.search || '',
    stored: readStored(),
    browserLanguages: browserLanguages(),
  });
  setLocale(initial.locale, { persist: initial.shouldPersist });
  return api;
}

export function initContrastToggle(win = window, doc = document, { button, announcer, translate: tFn } = {}) {
  const t = typeof tFn === 'function' ? tFn : (k) => translate(k, DEFAULT_LOCALE);

  function readStored() {
    try {
      return win.localStorage.getItem(CONTRAST_STORAGE_KEY);
    } catch {
      return null;
    }
  }

  function writeStored(value) {
    try {
      win.localStorage.setItem(CONTRAST_STORAGE_KEY, value);
    } catch (err) {
      console.warn('[a11y] could not persist contrast preference:', err);
    }
  }

  const prefersMore = Boolean(win.matchMedia && win.matchMedia('(prefers-contrast: more)').matches);
  const initial = resolveContrastPreference({ stored: readStored(), prefersMore });
  let mode = initial.contrast;

  function syncUi(announce = false) {
    const isHigh = mode === 'high';
    if (doc?.documentElement) {
      if (isHigh) {
        doc.documentElement.setAttribute('data-contrast', 'high');
      } else {
        doc.documentElement.removeAttribute('data-contrast');
      }
    }
    if (button) {
      button.setAttribute('aria-pressed', String(isHigh));
      button.setAttribute('aria-label', t(isHigh ? 'a11y.contrastLabelOn' : 'a11y.contrastLabelOff'));
      const label = button.querySelector('[data-control-label="contrast"]');
      if (label) {
        label.textContent = t(isHigh ? 'a11y.contrastOn' : 'a11y.contrastOff');
      }
    }
    if (announce && announcer) {
      announcer.textContent = t(isHigh ? 'a11y.contrastAnnounceOn' : 'a11y.contrastAnnounceOff');
    }
  }

  function toggle() {
    mode = mode === 'high' ? 'default' : 'high';
    writeStored(mode);
    syncUi(true);
    return mode;
  }

  syncUi(false);

  if (button) {
    button.addEventListener('click', toggle);
  }

  return {
    getContrast: () => mode,
    toggle,
    syncLabels: () => syncUi(false),
  };
}
