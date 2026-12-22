// Route table: pattern → page renderer. Sections drive the active tab in the navigation.
import { renderHome } from './pages/home.js';
import { renderTrainingOverview, renderSwimList, renderStrengthList, renderVBT } from './pages/training.js';
import { renderSwimEditor } from './pages/swimEditor.js';
import { renderSwimImport } from './pages/swimImport.js';
import { renderStrengthEditor, renderWorkoutVBT } from './pages/strengthEditor.js';
import { renderPlanList, renderPlanDetail, renderPlanEditor, renderPlanSession, renderPeriodization, renderPlanTargets } from './pages/plans.js';
import { renderRaces, renderRaceEditor, renderGoalEditor } from './pages/races.js';
import { renderTests, renderTestEditor } from './pages/diagnostics.js';
import { renderCheckIn, renderMeasurementEditor } from './pages/recovery.js';
import { renderNutrition, renderMealEditor, renderTargets, renderDayTotal } from './pages/nutrition.js';
import { renderBodyEntry } from './pages/body.js';
import { renderMeasurements } from './pages/measurements.js';
import { renderAnalysis } from './pages/analysis.js';
import { renderCoach } from './pages/coach.js';
import { renderAIReport } from './pages/aiReport.js';
import { renderWhoop } from './pages/whoop.js';
import { renderHevy } from './pages/hevy.js';
import { renderGithub } from './pages/github.js';
import { renderPlanRhythm, renderRhythmEntry } from './pages/planRhythm.js';
import { renderActivity } from './pages/activity.js';
import { renderHealth } from './pages/health.js';
import { renderGlossary } from './pages/glossary.js';
import { renderLive } from './pages/live.js';
import { renderRoutineEditor } from './pages/routines.js';
import { renderRoutineAI } from './pages/routineAI.js';
import { renderStrengthImport } from './pages/strengthImport.js';
import { renderPlanAI } from './pages/planAI.js';
import { renderSupplementSettings } from './pages/supplements.js';
import { renderSupplements, renderSubstance, renderIntakeEditor } from './pages/supplementsHub.js';
import { renderProfile, renderProfileEdit, renderReminders, renderData, renderImport, renderQuality, renderDemo, renderPrivacy } from './pages/profile.js';

const ID = '(?<id>[A-Za-z0-9-]+)';
const r = (path, section, title, render) => ({ pattern: new RegExp(`^${path}$`), section, title, render });

export const routes = [
  r('/home', 'home', 'Home', renderHome),
  r('/training', 'training', 'Training', renderTrainingOverview),
  r('/training/swim', 'training', 'Schwimmen', renderSwimList),
  r('/training/swim/new', 'training', 'Schwimmeinheit', renderSwimEditor),
  r('/training/swim/import', 'training', 'Einheit hochladen', renderSwimImport),
  r(`/training/swim/${ID}`, 'training', 'Schwimmeinheit', renderSwimEditor),
  r('/training/strength', 'training', 'Kraft', renderStrengthList),
  r('/live', 'training', 'Live-Training', renderLive),
  r('/training/routines', 'training', 'Kraft', renderStrengthList),
  r('/training/routines/ai', 'training', 'Routinen mit KI', renderRoutineAI),
  r('/training/routines/new', 'training', 'Neue Routine', renderRoutineEditor),
  r(`/training/routines/${ID}`, 'training', 'Routine', renderRoutineEditor),
  r('/training/strength/import', 'training', 'Training importieren', renderStrengthImport),
  r('/training/strength/new', 'training', 'Krafttraining', renderStrengthEditor),
  r(`/training/strength/${ID}/vbt`, 'training', 'VBT erfassen', renderWorkoutVBT),
  r(`/training/strength/${ID}`, 'training', 'Krafttraining', renderStrengthEditor),
  r('/training/vbt', 'training', 'VBT', renderVBT),
  r(`/training/activity/(?<id>[A-Za-z0-9:_-]+)`, 'training', 'WHOOP-Training', renderActivity),
  r('/training/plan', 'training', 'Trainingspläne', renderPlanList),
  r('/training/plan/new', 'training', 'Neuer Plan', renderPlanEditor),
  r('/training/plan/periodization', 'training', 'Periodisierung', renderPeriodization),
  r('/training/plan/ai', 'training', 'Plan mit KI', renderPlanAI),
  r(`/training/plan/${ID}/targets`, 'training', 'Wochenziele', renderPlanTargets),
  r(`/training/plan/${ID}/rhythm`, 'training', 'Wochenrhythmus', renderPlanRhythm),
  r(`/training/plan/${ID}/rhythm/(?<rid>[A-Za-z0-9-]+)`, 'training', 'Rhythmus-Einheit', renderRhythmEntry),
  r(`/training/plan/${ID}/edit`, 'training', 'Plan bearbeiten', renderPlanEditor),
  r(`/training/plan/${ID}/session/(?<sid>[A-Za-z0-9-]+)`, 'training', 'Geplante Einheit', renderPlanSession),
  r(`/training/plan/${ID}`, 'training', 'Trainingsplan', renderPlanDetail),
  r('/training/tests', 'training', 'Tests', renderTests),
  r('/training/tests/new', 'training', 'Test eintragen', renderTestEditor),
  r(`/training/tests/${ID}`, 'training', 'Test', renderTestEditor),
  r('/training/races', 'training', 'Wettkampf', renderRaces),
  r('/training/races/new', 'training', 'Zeit erfassen', renderRaceEditor),
  r(`/training/races/${ID}`, 'training', 'Ergebnis', renderRaceEditor),
  r('/training/goals/new', 'training', 'Wettkampfziel', renderGoalEditor),
  r(`/training/goals/${ID}`, 'training', 'Wettkampfziel', renderGoalEditor),
  r('/recovery', 'analysis', 'Erholung', (view, ctx) => renderAnalysis(view, { ...ctx, params: { ...ctx.params, tab: 'recovery' } })),
  r('/recovery/checkin', 'home', 'Check-in', renderCheckIn),
  r('/measurement/new', 'home', 'Messwert', renderMeasurementEditor),
  r(`/measurement/${ID}`, 'home', 'Messwert', renderMeasurementEditor),
  r('/nutrition', 'nutrition', 'Ernährung', renderNutrition),
  r('/nutrition/day', 'nutrition', 'Tagessumme', renderDayTotal),
  r('/nutrition/meal/new', 'nutrition', 'Mahlzeit', renderMealEditor),
  r(`/nutrition/meal/${ID}`, 'nutrition', 'Mahlzeit', renderMealEditor),
  r('/nutrition/targets', 'nutrition', 'Ernährungsziel', renderTargets),
  r('/supplements', 'nutrition', 'Supplemente', renderSupplements),
  r('/supplements/intake/new', 'nutrition', 'Einnahme', renderIntakeEditor),
  r(`/supplements/intake/${ID}`, 'nutrition', 'Einnahme', renderIntakeEditor),
  r('/supplements/s/(?<id>[A-Za-z0-9]+)', 'nutrition', 'Supplement', renderSubstance),
  r('/body', 'analysis', 'Körper', (view, ctx) => renderAnalysis(view, { ...ctx, params: { ...ctx.params, tab: 'body' } })),
  r('/measurements', 'profile', 'Messwerte', renderMeasurements),
  r('/body/new', 'home', 'Körpermessung', renderBodyEntry),
  r('/analysis', 'analysis', 'Analyse', renderAnalysis),
  r('/analysis/(?<tab>adaptation|explorer|correlations|profile|forecast|races|nutrition|strength|swim|zones|recovery|energy|body)', 'analysis', 'Analyse', renderAnalysis),
  r('/coach', 'coach', 'KI-Coach', renderCoach),
  r('/coach/ai', 'coach', 'KI-Bericht', renderAIReport),
  r('/coach/(?<tab>chat|reports|plan)', 'coach', 'KI-Coach', renderCoach),
  r('/profile', 'profile', 'Profil', renderProfile),
  r('/profile/edit', 'profile', 'Profil bearbeiten', renderProfileEdit),
  r('/profile/supplements', 'profile', 'Nahrungsergänzung', renderSupplementSettings),
  r('/profile/reminders', 'profile', 'Erinnerungen', renderReminders),
  r('/profile/data', 'profile', 'Daten & Sicherung', renderData),
  r('/profile/import', 'profile', 'Import', renderImport),
  r('/profile/whoop', 'profile', 'WHOOP', renderWhoop),
  r('/profile/hevy', 'profile', 'Hevy', renderHevy),
  r('/profile/github', 'profile', 'GitHub-Datensicherung', renderGithub),
  r('/profile/health', 'profile', 'Apple Health', renderHealth),
  r('/profile/glossary', 'profile', 'Kennzahlen-Lexikon', renderGlossary),
  r('/profile/quality', 'profile', 'Datenqualität', renderQuality),
  r('/profile/demo', 'profile', 'Demo-Modus', renderDemo),
  r('/profile/privacy', 'profile', 'Datenschutz & KI', renderPrivacy)
];
