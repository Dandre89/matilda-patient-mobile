// Mobile's own UI-chrome translations -- first installment, 2026-12-22.
// Mirrors web's front-end/src/config/translations.ts architecture
// (flat per-language key -> string maps + a getTranslation lookup with
// English fallback and {param} substitution) rather than inventing a
// different shape, so the two apps' translation conventions stay
// consistent for anyone working across both.
//
// Scope of this first pass, read before assuming a screen is done:
// navigation (drawer labels + header titles), the Login screen (every
// state: sign-in, forgot-password request/confirm, MFA code entry,
// backup-code recovery), and Settings (every section). This is a real,
// large, ongoing effort -- NOT a claim that every screen in the app is
// now translated. The remaining screens (Dashboard, Ask Iris, Account,
// Daily Progress, Activity Log, Sleep, Blood Pressure, Food Log,
// Charts, Insights, Documents) still render English-only UI text as of
// this commit; the backend-generated content (Iris's chat replies,
// Insights commentary, alert/digest emails) has been real and Spanish-
// aware since 2026-12-15 regardless of this file's own progress, since
// that's driven server-side by the same `language` setting this
// context now also drives client-side.
//
// zh (Chinese) deliberately NOT included here, matching this app's own
// Settings screen (`(['en', 'es'] as const)` -- the picker itself only
// ever offered two languages), even though web's own translations.ts
// carries a third zh block. Not a scope cut made silently: web's own
// CLAUDE.md documents an explicit, standing "holding off on Chinese"
// directive from Darren that predates this file -- mobile was never
// asked to add a third language the web app itself hasn't fully
// committed to either.

export type Language = 'en' | 'es';

type TranslationMap = Record<string, string>;

const en: TranslationMap = {
  // Common
  commonCancel: 'Cancel',
  commonSave: 'Save',
  commonBack: 'Back',
  commonLoading: 'Loading…',

  // Navigation (drawer labels + each screen's header title -- same
  // string serves both, per MatildaDrawer.tsx's own MENU_ITEMS shape)
  navDashboard: 'Dashboard',
  navInsights: 'Insights',
  navDocuments: 'My Documents',
  navAccount: 'Account',
  navProgress: 'Daily Progress',
  navActivityLog: 'Activity Log',
  navSleep: 'Sleep Tracking',
  navBloodPressure: 'Blood Pressure',
  navFoodLog: 'Food Log',
  navCharts: 'Charts & Metrics',
  navSettings: 'Settings',
  navAskIris: 'Ask Iris',
  navLogOut: 'Log Out',
  navBrandTagline: 'T2D',

  // Login -- sign-in
  loginEmail: 'Email',
  loginPassword: 'Password',
  loginSignIn: 'Sign In',
  loginForgotPassword: 'Forgot your password?',

  // Login -- MFA code entry
  loginAuthCode: 'Authentication code',
  loginVerifyAndSignIn: 'Verify & Sign In',
  loginLostDevice: 'Lost your device? Use a backup code',

  // Login -- forgot password: request a code
  loginResetInstructions: "Enter your email and we'll send you a verification code.",
  loginSendResetCode: 'Send Reset Code',
  loginBackToSignIn: 'Back to Sign In',

  // Login -- forgot password: confirm with code + new password
  loginResetSentInstructions: "We've sent a verification code to {email}. Enter it below along with your new password.",
  loginVerificationCode: 'Verification code',
  loginNewPassword: 'New password',
  loginConfirmNewPassword: 'Confirm new password',
  loginResetPassword: 'Reset Password',

  // Login -- backup-code 2FA recovery
  login2faOffTitle: 'Two-factor authentication is now off',
  login2faOffBody: "Your backup code was accepted. Two-factor authentication has been turned off for this account so you can sign in with just your password. Set it back up again right away once you're in.",
  loginSignInAgain: 'Sign In Again',
  loginUseBackupCode: 'Use a backup code',
  loginBackupCodeWarning: "Using a backup code turns two-factor authentication off for your account entirely -- you'll sign in with just your password afterward, then should set 2FA back up right away.",
  loginBackupCode: 'Backup code',
  loginRecoverAccount: 'Recover Account',
  loginCancel: 'Cancel',

  // Login -- taglines (the brand() helper's one varying line per screen)
  loginTaglineMfa: 'Enter the 6-digit code from your authenticator app.',
  loginTaglineReset: 'Reset your password',
  loginTaglineSignIn: 'Sign in to continue managing your health.',

  // Login -- validation / API error fallbacks
  loginEnterEmailPassword: 'Enter your email and password.',
  loginCouldNotSignIn: 'Could not sign in. Please try again.',
  loginCodeDidntMatch: "That code didn't match. Try again.",
  loginCouldNotSendResetCode: 'Could not send a reset code. Please check the email address and try again.',
  loginPasswordsDontMatch: "Those passwords don't match.",
  loginPasswordResetSuccess: 'Your password has been reset. Please sign in below.',
  loginCouldNotResetPassword: 'Could not reset the password. Please check the code and try again.',
  loginEnterBackupCode: 'Enter one of your backup codes.',
  loginBackupCodeNotAccepted: 'That backup code was not accepted.',

  // Settings -- Appearance / Display
  settingsAppearance: 'Appearance',
  settingsChooseTheme: 'Choose a color theme',
  settingsDisplaySettings: 'Display Settings',
  settingsTextSize: 'Text Size',
  settingsChooseTextSize: 'Choose how large text appears throughout the app',
  settingsSizeSmall: 'Small',
  settingsSizeMedium: 'Medium',
  settingsSizeLarge: 'Large',

  // Settings -- Notifications
  settingsNotifications: 'Notifications',
  settingsPushThisDevice: 'Push Notifications (This Device)',
  settingsPushDescription: "Registers this phone to receive push alerts for things like critical glucose readings and new messages from your care team. Email notifications below cover additional account activity.",
  settingsAlwaysOn: 'Always on',
  settingsPush: 'Push',
  settingsEmail: 'Email',

  // Settings -- Ask Iris
  settingsAskIris: 'Ask Iris',
  settingsTodaysChats: "Today's Chats with Iris",
  settingsMessagesUsedToday: '{used} of {cap} messages used today',
  settingsShareSummaries: 'Share Ask Iris Summaries with My Clinician',
  settingsShareSummariesDescription: 'Off by default -- your conversations with Iris stay private unless you turn this on',
  settingsVoiceChatPauseLength: 'Voice Chat Pause Length',
  settingsVoiceChatPauseDescription: 'How long Iris waits after you stop talking before she replies',

  // Settings -- General
  settingsGeneral: 'General',
  settingsLanguage: 'Language',
  settingsLanguageDescription: "Changes the language Iris, Insights, and emails use, and the app's own screens too",
  settingsEnglish: 'English',
  settingsSpanish: 'Español',

  // Settings -- per-category notification preferences (2026-12-21
  // backend feature, see settings-screen.tsx's own header comment)
  notifCriticalLabel: 'Critical Health Alerts',
  notifCriticalDesc: 'Dangerously low/high glucose readings, sustained trends. Push is always on; email is optional.',
  notifSecurityLabel: 'Account Security',
  notifSecurityDesc: 'Password changes, 2FA enabled/disabled, new device sign-in',
  notifActivityLabel: 'Account Activity',
  notifActivityDesc: 'Device paired, emergency contact updated',
  notifCareTeamLabel: 'Care Team',
  notifCareTeamDesc: 'Clinician invites, connections, and access changes',
  notifCareTeamMsgLabel: 'Care Team Messages',
  notifCareTeamMsgDesc: 'A message from your clinician',
  notifSyncLabel: 'Watch Sync Reminders',
  notifSyncDesc: "Nudges to open the app before unsynced watch data is lost",
  notifMissedLabel: 'Missed Logging Reminders',
  notifMissedDesc: "Haven't logged glucose, food, or hit your step goal today",
  notifDigestLabel: 'Weekly Health Digest',
  notifDigestDesc: 'Your trailing 7-day glucose/steps/meals/sleep summary',
  notifA1cLabel: 'A1C Reminder',
  notifA1cDesc: "It's been 90+ days since your last logged A1C",
  notifInsightsLabel: 'Daily Insights',
  notifInsightsDesc: "Iris's daily pattern commentary on your logged activity/sleep/food",
  notifMilestonesLabel: 'Step & Activity Milestones',
  notifMilestonesDesc: 'Hitting a step goal, a streak badge',

  // Dashboard (index.tsx)
  dashWelcomeBack: 'Welcome back{name}.',
  dashHealthOverview: 'Your health overview',
  dashQuickLog: 'Quick Log',
  dashQuickActions: 'Quick Actions',
  dashRecentInsights: 'Recent Insights',
  dashViewAll: 'View All',
  dashNoInsightsYet: 'Nothing yet -- insights show up here as you log more.',
  dashUpcomingAppointments: 'Upcoming Appointments',
  dashNoAppointmentsCopy: "MATILDA doesn't store appointments -- open your own calendar to check or add one.",
  dashOpenCalendar: 'Open My Calendar',
  dashSignOut: 'Sign out',
  dashAvgGlucose: 'Avg Glucose Today',
  dashStepsToday: 'Steps Today',
  dashLatestA1C: 'Latest A1C',
  dashCaloriesToday: 'Calories Today',
  dashCurrentWeight: 'Current Weight',
  dashNoGlucoseYet: 'No glucose logged yet',
  dashNoStepsYet: 'No steps synced yet',
  dashNoA1CYet: 'No A1C logged yet',
  dashNoMealsToday: 'No meals logged today',
  dashNoWeightYet: 'No weight logged yet',
  dashWithinTargetRange: 'Within target range',
  dashPctOfGoal: '{pct}% of goal',
  dashExcellentControl: 'Excellent control',
  dashMealsLoggedCount: '{count} meals logged',
  dashMealSingular: 'meal logged',
  dashMealsPlural: 'meals logged',
  dashFirstEntryLogged: 'First entry logged',
  dashWeightChangeSinceLast: '{signAndValue} lbs since last entry',
  dashGlucose: 'Glucose',
  dashBloodPressure: 'Blood Pressure',
  dashWeight: 'Weight',
  dashFasting: 'Fasting',
  dashPostMeal: 'Post-Meal',
  dashLogProgress: 'Log Progress',
  dashAskHealthCoach: 'Ask Health Coach',
  dashViewDocuments: 'View Documents',
  dashViewCharts: 'View Charts',
  dashInsightFallback: 'Insight',
  dashViewFallback: 'View',
  dashTargetRange: 'Target Range',
  dashGoal: 'Goal',
  dashTarget: 'Target',
  catDiet: 'Diet',
  catActivity: 'Activity',
  catSleep: 'Sleep',
  catGeneral: 'General',
  sevInfo: 'Info',
  sevWarning: 'Warning',
  sevAlert: 'Alert',
  sevSuccess: 'Success',
  timeJustNow: 'just now',
  timeMinutesAgo: '{n}m ago',
  timeHoursAgo: '{n}h ago',
  timeDaysAgo: '{n}d ago',

  // Daily Progress
  dpToday: 'Today',
  dpYesterday: 'Yesterday',
  dpProgressToward: 'Progress Toward Goals',
  dpTodaysChecklist: "Today's Checklist ({done} of {total})",
  dpDateChecklist: '{date} Checklist ({done} of {total})',
  dpSubGoals: 'Sub-Goals ({done} of {total})',
  dpAutoFromFoodLog: 'Auto, from Food Log',
  checklistTakeInsulin: 'Take Insulin',
  checklistEatBreakfast: 'Eat Breakfast',
  checklistExercise30: '30 Minutes of Exercise',
  checklistDrinkWater: 'Drink 8 Glasses of Water',
  checklistCheckGlucose: 'Check Blood Glucose',
  checklistTrackCarbs: 'Track Carbohydrate Intake',
  checklistLogWeight: 'Log Weight',
  subgoalWater: 'Drink 8 cups of water',
  subgoalSteps: 'Walk an extra 1,000 steps',
  subgoalWindDown: 'Wind down 30 minutes earlier',
  subgoalSwapMeal: 'Swap one processed meal for a whole food option',

  // Insights
  insTabAll: 'All',
  insTabDiet: 'Diet',
  insTabActivity: 'Activity',
  insTabSleep: 'Sleep',
  insTabAlerts: 'Alerts',
  insHealthInsights: 'Health Insights',
  insNewCount: '{count} New',
  insMarkAllRead: 'Mark all as read',
  insNoneYet: 'No insights here yet.',
  insTapForDetails: 'Tap card for physiological analysis and full details',
  insSeverityLabel: 'SEVERITY: {severity}',
  insAnalysisHeading: 'Physiological Analysis & Recommendations',
  insCloseDetails: 'Close details',
  insTryThisNow: 'Try this now',
  tipDietTitle: '💡 Healthy Eating Practice',
  tipDiet1: 'Prioritize complex carbs (vegetables, whole grains) over simple sugars.',
  tipDiet2: 'Always pair carbohydrates with a protein or healthy fat source.',
  tipDiet3: 'Track daily calorie and macro breakdowns in your Food Log.',
  tipActivityTitle: '💡 Physical Activity Practice',
  tipActivity1: 'Aim for at least 150 minutes of moderate activity per week.',
  tipActivity2: 'Break up sedentary hours with 2-3 minute micro-walks.',
  tipActivity3: 'Log walks, workouts, and recreation in your Activity Log.',
  tipSleepTitle: '💡 Sleep Hygiene Practice',
  tipSleep1: 'Maintain a consistent schedule even on weekends.',
  tipSleep2: 'Keep your bedroom cool, dark, and device-free.',
  tipSleep3: 'Review deep/REM cycles inside Sleep Tracking page regularly.',

  // Account -- Profile
  acctProfile: 'Profile',
  acctEdit: 'Edit',
  acctSavingEllipsis: 'Saving...',
  acctFirstName: 'First name',
  acctLastName: 'Last name',
  acctDobEditPlaceholder: 'Date of Birth (YYYY-MM-DD)',
  acctPhone: 'Phone',
  acctAddress: 'Address',
  acctName: 'Name',
  acctEmail: 'Email',
  acctDob: 'Date of Birth',

  // Account -- Existing Conditions / Medications
  acctExistingConditions: 'Existing Conditions',
  acctCondHypertension: 'Hypertension',
  acctCondCholesterol: 'High Cholesterol',
  acctCondDiabetes: 'Type 2 Diabetes',
  acctMedications: 'Medications',
  acctCheckingMeds: 'Checking medications...',
  acctNoActiveMeds: 'No active medications.',
  acctPrescribedBy: 'Prescribed by {name}',

  // Account -- Learning Progress
  acctLearningProgress: "Matilda's Learning Progress",
  acctLearningCompleteDesc: 'Matilda has enough of your real logged history now -- daily AI insights about your routines (activity, sleep, food patterns) are fully active.',
  acctLearningProgressDesc: 'Matilda learns your routine from what you log -- any real entry counts (activity, sleep, food, glucose, steps). Once {days} real days of history build up, daily AI pattern insights about your routine turn on. Everything else in the app already works normally in the meantime.',
  acctDaysOfDays: '{logged} of {required} days',
  acctResetLearningProgress: 'Reset Learning Progress',
  acctResetLearningProgressQ: 'Reset Learning Progress?',
  acctResetLearningBody: "This restarts Matilda's 30-day learning clock from zero -- she'll stop giving proactive advice until she's learned your routine again. No logged health data is deleted. Enter your password to confirm.",
  acctYesReset: 'Yes, Reset',
  acctEnterPasswordConfirm: 'Enter your password to confirm.',
  acctIncorrectPassword: 'Incorrect password.',
  acctCouldNotVerifyPassword: 'Could not verify password. Please try again.',

  // Account -- Emergency Contacts
  acctEmergencyContacts: 'Emergency Contacts',
  acctNoContactsEdit: 'No emergency contacts yet -- tap + to add one.',
  acctContactN: 'Contact {n}',
  acctRelationship: 'Relationship',
  acctEmailOptional: 'Email (optional)',
  acctAddressOptional: 'Address (optional)',
  acctNoContactsView: 'No emergency contacts on file.',

  // Account -- Clinician Access
  acctClinicianAccess: 'Clinician Access',
  acctNoClinicianConnections: 'No clinician connections yet.',
  acctClinicianPracticeFallback: 'A clinician practice',
  acctStatusPending: 'Wants to connect to your MATILDA data',
  acctStatusAccepted: 'Connected -- can view your synced health data',
  acctStatusDeclined: 'Declined',
  acctStatusRevoked: 'Disconnected',
  acctAccept: 'Accept',
  acctDecline: 'Decline',
  acctDisconnect: 'Disconnect',
  acctDisconnectClinicianTitle: 'Disconnect clinician access?',
  acctDisconnectClinicianBody: '{practice} will no longer be able to see your synced health data. You can reconnect later if they invite you again.',
  acctDisconnectClinicianFallback: 'This clinician',

  // Account -- Messages from Clinician
  acctMessagesFromClinician: 'Messages from Clinician',
  acctCheckingMessages: 'Checking messages...',
  acctNoMessagesYet: 'No messages yet.',
  acctYourClinicianFallback: 'Your clinician',

  // Account -- My Devices
  acctMyDevices: 'My Devices',
  acctSyncingEllipsis: 'Syncing...',
  acctConnectingEllipsis: 'Connecting...',
  acctTalkingToWatch: 'Talking to your watch...',
  acctPairedWatchFallback: 'Paired watch',
  acctLastSynced: 'Last synced {when}',
  acctSourceThisApp: ' (this app)',
  acctSourceDesktopBrowser: ' (desktop browser)',
  acctSourceAutomatic: ' (automatic)',
  acctSyncGapWarning: "It's been a couple days since your last sync -- open MATILDA with your watch nearby soon to avoid losing data it's only holding onto temporarily.",
  acctAutoSyncDesc: 'Syncs automatically while MATILDA is open -- Sync Now just does it right now instead of waiting.',
  acctSyncNow: 'Sync Now',
  acctForgetDevice: 'Forget Device',
  acctPairDeviceDesc: "Pair your watch to sync steps, heart rate, sleep and stress data directly from this app. Once paired, it syncs automatically while MATILDA is open -- no need to come back and tap anything.",
  acctPairAndSync: 'Pair & Sync',
  acctShowSyncDetails: 'Show sync details',
  acctHideSyncDetails: 'Hide sync details',
  acctForgetWatchTitle: 'Forget this watch?',
  acctForgetWatchBody: "You'll need to pair it again the next time you want to sync.",
  commonForget: 'Forget',
  acctSelectYourWatch: 'Select Your Watch',
  acctWatchPickHint: "Most watches don't advertise their name clearly -- if you're not sure which one is yours, check the strongest signal first, or look for a name close to your watch's model.",
  acctScanningEllipsis: 'Scanning...',
  acctNoDevicesFound: 'No devices found yet.',
  acctSignalDbm: 'Signal: {rssi} dBm',

  // Account -- section titles / footer
  acctSecurity: 'Security',
  acctPasswordTitle: 'Password',
  acctDeleteAccountTitle: 'Delete Account',
  acctDeletedTitle: 'Account deleted',
  acctDeletedBody: 'Your MATILDA sign-in has been permanently deleted.',
};

const es: TranslationMap = {
  // Common
  commonCancel: 'Cancelar',
  commonSave: 'Guardar',
  commonBack: 'Atrás',
  commonLoading: 'Cargando…',

  // Navigation
  navDashboard: 'Panel',
  navInsights: 'Información',
  navDocuments: 'Mis Documentos',
  navAccount: 'Cuenta',
  navProgress: 'Progreso Diario',
  navActivityLog: 'Registro de Actividad',
  navSleep: 'Seguimiento del Sueño',
  navBloodPressure: 'Presión Arterial',
  navFoodLog: 'Registro de Comidas',
  navCharts: 'Gráficos y Métricas',
  navSettings: 'Configuración',
  navAskIris: 'Pregúntale a Iris',
  navLogOut: 'Cerrar Sesión',
  navBrandTagline: 'T2D',

  // Login -- sign-in
  loginEmail: 'Correo electrónico',
  loginPassword: 'Contraseña',
  loginSignIn: 'Iniciar Sesión',
  loginForgotPassword: '¿Olvidaste tu contraseña?',

  // Login -- MFA code entry
  loginAuthCode: 'Código de autenticación',
  loginVerifyAndSignIn: 'Verificar e Iniciar Sesión',
  loginLostDevice: '¿Perdiste tu dispositivo? Usa un código de respaldo',

  // Login -- forgot password: request a code
  loginResetInstructions: 'Ingresa tu correo electrónico y te enviaremos un código de verificación.',
  loginSendResetCode: 'Enviar Código de Restablecimiento',
  loginBackToSignIn: 'Volver a Iniciar Sesión',

  // Login -- forgot password: confirm with code + new password
  loginResetSentInstructions: 'Hemos enviado un código de verificación a {email}. Ingrésalo junto con tu nueva contraseña.',
  loginVerificationCode: 'Código de verificación',
  loginNewPassword: 'Nueva contraseña',
  loginConfirmNewPassword: 'Confirmar nueva contraseña',
  loginResetPassword: 'Restablecer Contraseña',

  // Login -- backup-code 2FA recovery
  login2faOffTitle: 'La autenticación de dos factores ahora está desactivada',
  login2faOffBody: 'Se aceptó tu código de respaldo. La autenticación de dos factores se ha desactivado para esta cuenta para que puedas iniciar sesión solo con tu contraseña. Vuelve a configurarla tan pronto como ingreses.',
  loginSignInAgain: 'Iniciar Sesión de Nuevo',
  loginUseBackupCode: 'Usar un código de respaldo',
  loginBackupCodeWarning: 'Usar un código de respaldo desactiva la autenticación de dos factores de tu cuenta por completo -- después iniciarás sesión solo con tu contraseña, y deberías volver a configurar 2FA de inmediato.',
  loginBackupCode: 'Código de respaldo',
  loginRecoverAccount: 'Recuperar Cuenta',
  loginCancel: 'Cancelar',

  // Login -- taglines
  loginTaglineMfa: 'Ingresa el código de 6 dígitos de tu aplicación de autenticación.',
  loginTaglineReset: 'Restablece tu contraseña',
  loginTaglineSignIn: 'Inicia sesión para seguir administrando tu salud.',

  // Login -- validation / API error fallbacks
  loginEnterEmailPassword: 'Ingresa tu correo electrónico y contraseña.',
  loginCouldNotSignIn: 'No se pudo iniciar sesión. Inténtalo de nuevo.',
  loginCodeDidntMatch: 'Ese código no coincide. Inténtalo de nuevo.',
  loginCouldNotSendResetCode: 'No se pudo enviar un código de restablecimiento. Verifica el correo electrónico e inténtalo de nuevo.',
  loginPasswordsDontMatch: 'Esas contraseñas no coinciden.',
  loginPasswordResetSuccess: 'Tu contraseña ha sido restablecida. Inicia sesión a continuación.',
  loginCouldNotResetPassword: 'No se pudo restablecer la contraseña. Verifica el código e inténtalo de nuevo.',
  loginEnterBackupCode: 'Ingresa uno de tus códigos de respaldo.',
  loginBackupCodeNotAccepted: 'Ese código de respaldo no fue aceptado.',

  // Settings -- Appearance / Display
  settingsAppearance: 'Apariencia',
  settingsChooseTheme: 'Elige un tema de color',
  settingsDisplaySettings: 'Configuración de Pantalla',
  settingsTextSize: 'Tamaño de Texto',
  settingsChooseTextSize: 'Elige qué tan grande aparece el texto en toda la aplicación',
  settingsSizeSmall: 'Pequeño',
  settingsSizeMedium: 'Mediano',
  settingsSizeLarge: 'Grande',

  // Settings -- Notifications
  settingsNotifications: 'Notificaciones',
  settingsPushThisDevice: 'Notificaciones Push (Este Dispositivo)',
  settingsPushDescription: 'Registra este teléfono para recibir alertas push sobre cosas como lecturas críticas de glucosa y nuevos mensajes de tu equipo de atención. Las notificaciones por correo a continuación cubren otra actividad de la cuenta.',
  settingsAlwaysOn: 'Siempre activo',
  settingsPush: 'Push',
  settingsEmail: 'Correo',

  // Settings -- Ask Iris
  settingsAskIris: 'Pregúntale a Iris',
  settingsTodaysChats: 'Chats de Hoy con Iris',
  settingsMessagesUsedToday: '{used} de {cap} mensajes usados hoy',
  settingsShareSummaries: 'Compartir Resúmenes de Iris con Mi Médico',
  settingsShareSummariesDescription: 'Desactivado de forma predeterminada -- tus conversaciones con Iris permanecen privadas a menos que actives esto',
  settingsVoiceChatPauseLength: 'Duración de Pausa del Chat de Voz',
  settingsVoiceChatPauseDescription: 'Cuánto tiempo espera Iris después de que dejas de hablar antes de responder',

  // Settings -- General
  settingsGeneral: 'General',
  settingsLanguage: 'Idioma',
  settingsLanguageDescription: 'Cambia el idioma que usan Iris, Información y los correos, y también las propias pantallas de la aplicación',
  settingsEnglish: 'English',
  settingsSpanish: 'Español',

  // Settings -- per-category notification preferences
  notifCriticalLabel: 'Alertas Críticas de Salud',
  notifCriticalDesc: 'Lecturas de glucosa peligrosamente bajas/altas, tendencias sostenidas. Push siempre está activo; el correo es opcional.',
  notifSecurityLabel: 'Seguridad de la Cuenta',
  notifSecurityDesc: 'Cambios de contraseña, 2FA activado/desactivado, inicio de sesión en un nuevo dispositivo',
  notifActivityLabel: 'Actividad de la Cuenta',
  notifActivityDesc: 'Dispositivo emparejado, contacto de emergencia actualizado',
  notifCareTeamLabel: 'Equipo de Atención',
  notifCareTeamDesc: 'Invitaciones de médicos, conexiones y cambios de acceso',
  notifCareTeamMsgLabel: 'Mensajes del Equipo de Atención',
  notifCareTeamMsgDesc: 'Un mensaje de tu médico',
  notifSyncLabel: 'Recordatorios de Sincronización del Reloj',
  notifSyncDesc: 'Avisos para abrir la aplicación antes de perder datos del reloj sin sincronizar',
  notifMissedLabel: 'Recordatorios de Registro Faltante',
  notifMissedDesc: 'No has registrado glucosa, comida, o alcanzado tu meta de pasos hoy',
  notifDigestLabel: 'Resumen Semanal de Salud',
  notifDigestDesc: 'Tu resumen de 7 días de glucosa/pasos/comidas/sueño',
  notifA1cLabel: 'Recordatorio de A1C',
  notifA1cDesc: 'Han pasado más de 90 días desde tu última A1C registrada',
  notifInsightsLabel: 'Información Diaria',
  notifInsightsDesc: 'El comentario diario de Iris sobre tu actividad, sueño y comida registrados',
  notifMilestonesLabel: 'Hitos de Pasos y Actividad',
  notifMilestonesDesc: 'Alcanzar una meta de pasos, una insignia de racha',

  // Dashboard (index.tsx)
  dashWelcomeBack: 'Bienvenido de nuevo{name}.',
  dashHealthOverview: 'Tu resumen de salud',
  dashQuickLog: 'Registro Rápido',
  dashQuickActions: 'Acciones Rápidas',
  dashRecentInsights: 'Información Reciente',
  dashViewAll: 'Ver Todo',
  dashNoInsightsYet: 'Nada todavía -- la información aparecerá aquí a medida que registres más.',
  dashUpcomingAppointments: 'Próximas Citas',
  dashNoAppointmentsCopy: 'MATILDA no almacena citas -- abre tu propio calendario para consultar o agregar una.',
  dashOpenCalendar: 'Abrir Mi Calendario',
  dashSignOut: 'Cerrar sesión',
  dashAvgGlucose: 'Glucosa Promedio Hoy',
  dashStepsToday: 'Pasos Hoy',
  dashLatestA1C: 'Última A1C',
  dashCaloriesToday: 'Calorías Hoy',
  dashCurrentWeight: 'Peso Actual',
  dashNoGlucoseYet: 'No hay glucosa registrada',
  dashNoStepsYet: 'No hay pasos sincronizados',
  dashNoA1CYet: 'No hay A1C registrada',
  dashNoMealsToday: 'No hay comidas registradas hoy',
  dashNoWeightYet: 'No hay peso registrado',
  dashWithinTargetRange: 'Dentro del rango objetivo',
  dashPctOfGoal: '{pct}% de la meta',
  dashExcellentControl: 'Control excelente',
  dashMealsLoggedCount: '{count} comidas registradas',
  dashMealSingular: 'comida registrada',
  dashMealsPlural: 'comidas registradas',
  dashFirstEntryLogged: 'Primer registro guardado',
  dashWeightChangeSinceLast: '{signAndValue} lbs desde el último registro',
  dashGlucose: 'Glucosa',
  dashBloodPressure: 'Presión Arterial',
  dashWeight: 'Peso',
  dashFasting: 'Ayunas',
  dashPostMeal: 'Después de Comer',
  dashLogProgress: 'Registrar Progreso',
  dashAskHealthCoach: 'Preguntar a la Entrenadora de Salud',
  dashViewDocuments: 'Ver Documentos',
  dashViewCharts: 'Ver Gráficos',
  dashInsightFallback: 'Información',
  dashViewFallback: 'Ver',
  dashTargetRange: 'Rango Objetivo',
  dashGoal: 'Meta',
  dashTarget: 'Objetivo',
  catDiet: 'Dieta',
  catActivity: 'Actividad',
  catSleep: 'Sueño',
  catGeneral: 'General',
  sevInfo: 'Información',
  sevWarning: 'Advertencia',
  sevAlert: 'Alerta',
  sevSuccess: 'Éxito',
  timeJustNow: 'ahora mismo',
  timeMinutesAgo: 'hace {n}m',
  timeHoursAgo: 'hace {n}h',
  timeDaysAgo: 'hace {n}d',

  // Daily Progress
  dpToday: 'Hoy',
  dpYesterday: 'Ayer',
  dpProgressToward: 'Progreso Hacia las Metas',
  dpTodaysChecklist: 'Lista de Hoy ({done} de {total})',
  dpDateChecklist: 'Lista de {date} ({done} de {total})',
  dpSubGoals: 'Submetas ({done} de {total})',
  dpAutoFromFoodLog: 'Automático, del Registro de Comidas',
  checklistTakeInsulin: 'Tomar Insulina',
  checklistEatBreakfast: 'Desayunar',
  checklistExercise30: '30 Minutos de Ejercicio',
  checklistDrinkWater: 'Beber 8 Vasos de Agua',
  checklistCheckGlucose: 'Revisar Glucosa en Sangre',
  checklistTrackCarbs: 'Registrar Carbohidratos',
  checklistLogWeight: 'Registrar Peso',
  subgoalWater: 'Beber 8 tazas de agua',
  subgoalSteps: 'Caminar 1,000 pasos adicionales',
  subgoalWindDown: 'Relajarte 30 minutos antes',
  subgoalSwapMeal: 'Cambiar una comida procesada por una opción integral',

  // Insights
  insTabAll: 'Todo',
  insTabDiet: 'Dieta',
  insTabActivity: 'Actividad',
  insTabSleep: 'Sueño',
  insTabAlerts: 'Alertas',
  insHealthInsights: 'Información de Salud',
  insNewCount: '{count} Nuevas',
  insMarkAllRead: 'Marcar todo como leído',
  insNoneYet: 'Todavía no hay información aquí.',
  insTapForDetails: 'Toca la tarjeta para ver el análisis fisiológico y los detalles completos',
  insSeverityLabel: 'GRAVEDAD: {severity}',
  insAnalysisHeading: 'Análisis Fisiológico y Recomendaciones',
  insCloseDetails: 'Cerrar detalles',
  insTryThisNow: 'Pruébalo ahora',
  tipDietTitle: '💡 Práctica de Alimentación Saludable',
  tipDiet1: 'Prioriza los carbohidratos complejos (vegetales, granos integrales) sobre los azúcares simples.',
  tipDiet2: 'Siempre combina los carbohidratos con una fuente de proteína o grasa saludable.',
  tipDiet3: 'Registra el desglose diario de calorías y macros en tu Registro de Comidas.',
  tipActivityTitle: '💡 Práctica de Actividad Física',
  tipActivity1: 'Procura al menos 150 minutos de actividad moderada por semana.',
  tipActivity2: 'Interrumpe las horas sedentarias con micro-caminatas de 2-3 minutos.',
  tipActivity3: 'Registra caminatas, ejercicios y recreación en tu Registro de Actividad.',
  tipSleepTitle: '💡 Práctica de Higiene del Sueño',
  tipSleep1: 'Mantén un horario constante incluso los fines de semana.',
  tipSleep2: 'Mantén tu habitación fresca, oscura y sin dispositivos.',
  tipSleep3: 'Revisa tus ciclos profundos/REM regularmente en la página de Seguimiento del Sueño.',

  // Account -- Profile
  acctProfile: 'Perfil',
  acctEdit: 'Editar',
  acctSavingEllipsis: 'Guardando...',
  acctFirstName: 'Nombre',
  acctLastName: 'Apellido',
  acctDobEditPlaceholder: 'Fecha de Nacimiento (AAAA-MM-DD)',
  acctPhone: 'Teléfono',
  acctAddress: 'Dirección',
  acctName: 'Nombre',
  acctEmail: 'Correo electrónico',
  acctDob: 'Fecha de Nacimiento',

  // Account -- Existing Conditions / Medications
  acctExistingConditions: 'Condiciones Existentes',
  acctCondHypertension: 'Hipertensión',
  acctCondCholesterol: 'Colesterol Alto',
  acctCondDiabetes: 'Diabetes Tipo 2',
  acctMedications: 'Medicamentos',
  acctCheckingMeds: 'Revisando medicamentos...',
  acctNoActiveMeds: 'No hay medicamentos activos.',
  acctPrescribedBy: 'Recetado por {name}',

  // Account -- Learning Progress
  acctLearningProgress: 'Progreso de Aprendizaje de Matilda',
  acctLearningCompleteDesc: 'Matilda ya tiene suficiente de tu historial real registrado -- la información diaria de IA sobre tus rutinas (actividad, sueño, patrones de comida) está completamente activa.',
  acctLearningProgressDesc: 'Matilda aprende tu rutina de lo que registras -- cualquier entrada real cuenta (actividad, sueño, comida, glucosa, pasos). Una vez que se acumulen {days} días reales de historial, se activará la información diaria de IA sobre tu rutina. Todo lo demás en la app ya funciona con normalidad mientras tanto.',
  acctDaysOfDays: '{logged} de {required} días',
  acctResetLearningProgress: 'Reiniciar Progreso de Aprendizaje',
  acctResetLearningProgressQ: '¿Reiniciar Progreso de Aprendizaje?',
  acctResetLearningBody: 'Esto reinicia el reloj de aprendizaje de 30 días de Matilda desde cero -- dejará de dar consejos proactivos hasta que vuelva a aprender tu rutina. No se elimina ningún dato de salud registrado. Ingresa tu contraseña para confirmar.',
  acctYesReset: 'Sí, Reiniciar',
  acctEnterPasswordConfirm: 'Ingresa tu contraseña para confirmar.',
  acctIncorrectPassword: 'Contraseña incorrecta.',
  acctCouldNotVerifyPassword: 'No se pudo verificar la contraseña. Inténtalo de nuevo.',

  // Account -- Emergency Contacts
  acctEmergencyContacts: 'Contactos de Emergencia',
  acctNoContactsEdit: 'Todavía no hay contactos de emergencia -- toca + para agregar uno.',
  acctContactN: 'Contacto {n}',
  acctRelationship: 'Relación',
  acctEmailOptional: 'Correo electrónico (opcional)',
  acctAddressOptional: 'Dirección (opcional)',
  acctNoContactsView: 'No hay contactos de emergencia registrados.',

  // Account -- Clinician Access
  acctClinicianAccess: 'Acceso del Médico',
  acctNoClinicianConnections: 'Todavía no hay conexiones con médicos.',
  acctClinicianPracticeFallback: 'Una práctica médica',
  acctStatusPending: 'Quiere conectarse a tus datos de MATILDA',
  acctStatusAccepted: 'Conectado -- puede ver tus datos de salud sincronizados',
  acctStatusDeclined: 'Rechazado',
  acctStatusRevoked: 'Desconectado',
  acctAccept: 'Aceptar',
  acctDecline: 'Rechazar',
  acctDisconnect: 'Desconectar',
  acctDisconnectClinicianTitle: '¿Desconectar el acceso del médico?',
  acctDisconnectClinicianBody: '{practice} ya no podrá ver tus datos de salud sincronizados. Puedes volver a conectarte más tarde si te invitan de nuevo.',
  acctDisconnectClinicianFallback: 'Este médico',

  // Account -- Messages from Clinician
  acctMessagesFromClinician: 'Mensajes del Médico',
  acctCheckingMessages: 'Revisando mensajes...',
  acctNoMessagesYet: 'Todavía no hay mensajes.',
  acctYourClinicianFallback: 'Tu médico',

  // Account -- My Devices
  acctMyDevices: 'Mis Dispositivos',
  acctSyncingEllipsis: 'Sincronizando...',
  acctConnectingEllipsis: 'Conectando...',
  acctTalkingToWatch: 'Comunicándose con tu reloj...',
  acctPairedWatchFallback: 'Reloj emparejado',
  acctLastSynced: 'Última sincronización {when}',
  acctSourceThisApp: ' (esta app)',
  acctSourceDesktopBrowser: ' (navegador de escritorio)',
  acctSourceAutomatic: ' (automático)',
  acctSyncGapWarning: 'Han pasado un par de días desde tu última sincronización -- abre MATILDA con tu reloj cerca pronto para evitar perder datos que solo se guardan temporalmente.',
  acctAutoSyncDesc: 'Se sincroniza automáticamente mientras MATILDA está abierta -- Sincronizar Ahora solo lo hace de inmediato en lugar de esperar.',
  acctSyncNow: 'Sincronizar Ahora',
  acctForgetDevice: 'Olvidar Dispositivo',
  acctPairDeviceDesc: 'Empareja tu reloj para sincronizar pasos, ritmo cardíaco, sueño y datos de estrés directamente desde esta app. Una vez emparejado, se sincroniza automáticamente mientras MATILDA está abierta -- no necesitas volver a tocar nada.',
  acctPairAndSync: 'Emparejar y Sincronizar',
  acctShowSyncDetails: 'Mostrar detalles de sincronización',
  acctHideSyncDetails: 'Ocultar detalles de sincronización',
  acctForgetWatchTitle: '¿Olvidar este reloj?',
  acctForgetWatchBody: 'Necesitarás emparejarlo de nuevo la próxima vez que quieras sincronizar.',
  commonForget: 'Olvidar',
  acctSelectYourWatch: 'Selecciona Tu Reloj',
  acctWatchPickHint: 'La mayoría de los relojes no muestran su nombre claramente -- si no estás seguro de cuál es el tuyo, revisa primero la señal más fuerte, o busca un nombre parecido al modelo de tu reloj.',
  acctScanningEllipsis: 'Escaneando...',
  acctNoDevicesFound: 'Todavía no se encontraron dispositivos.',
  acctSignalDbm: 'Señal: {rssi} dBm',

  // Account -- section titles / footer
  acctSecurity: 'Seguridad',
  acctPasswordTitle: 'Contraseña',
  acctDeleteAccountTitle: 'Eliminar Cuenta',
  acctDeletedTitle: 'Cuenta eliminada',
  acctDeletedBody: 'Tu inicio de sesión de MATILDA ha sido eliminado permanentemente.',
};

export const translations: Record<Language, TranslationMap> = { en, es };

export function getTranslation(language: Language, key: string, params?: Record<string, string>): string {
  let text = translations[language]?.[key] || translations.en[key] || key;
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      text = text.replace(`{${k}}`, v);
    });
  }
  return text;
}
