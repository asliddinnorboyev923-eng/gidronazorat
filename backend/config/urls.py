from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.access import views as access
from apps.accounts import views as accounts
from apps.alerts import views as alerts
from apps.audit import views as audit
from apps.energy import views as energy
from apps.hr import views as hr
from apps.integration import views as integration
from apps.maintenance import views as eam
from apps.scada import views as scada
from apps.simulator import views as simulator

router = DefaultRouter(trailing_slash=False)
router.register("users", accounts.UserViewSet, basename="users")
router.register("alerts/recipients", alerts.RecipientViewSet, basename="recipients")
router.register("alerts", alerts.AlertViewSet, basename="alerts")
router.register("audit", audit.AuditLogViewSet, basename="audit")
router.register("scada/parameters", scada.ParameterViewSet, basename="scada-parameters")
router.register("energy/meters", energy.MeterViewSet, basename="meters")
router.register("energy/plans", energy.PlanViewSet, basename="plans")
router.register("energy/exports", energy.ExportViewSet, basename="exports")
router.register("maintenance/equipment", eam.EquipmentViewSet, basename="equipment")
router.register("maintenance/plans", eam.PlanViewSet, basename="ppr")
router.register("maintenance/parts", eam.PartViewSet, basename="parts")
router.register("maintenance/defects", eam.DefectViewSet, basename="defects")
router.register("maintenance/work-orders", eam.WorkOrderViewSet, basename="work-orders")
router.register("hr/departments", hr.DepartmentViewSet, basename="departments")
router.register("hr/employees", hr.EmployeeViewSet, basename="employees")
router.register("hr/qualifications", hr.QualificationViewSet, basename="qualifications")
router.register("hr/vacancies", hr.VacancyViewSet, basename="vacancies")
router.register("hr/candidates", hr.CandidateViewSet, basename="candidates")
router.register("hr/orders", hr.HROrderViewSet, basename="hr-orders")
router.register("hr/shifts", hr.ShiftViewSet, basename="shifts")
router.register("hr/assignments", hr.AssignmentViewSet, basename="assignments")
router.register("hr/holidays", hr.HolidayViewSet, basename="holidays")
router.register("hr/timesheet", hr.TimesheetViewSet, basename="timesheet")
router.register("hr/discipline", hr.DisciplineViewSet, basename="discipline")
router.register("access/zones", access.ZoneViewSet, basename="zones")
router.register("access/devices", access.DeviceViewSet, basename="devices")
router.register("access/grants", access.GrantViewSet, basename="grants")
router.register("access/visitors", access.VisitorViewSet, basename="visitors")
router.register("access/credentials", access.CredentialViewSet, basename="credentials")
router.register("access/events", access.EventViewSet, basename="access-events")

api = [
    path("auth/csrf", accounts.csrf),
    path("auth/login", accounts.login_view),
    path("auth/login/otp", accounts.login_otp_view),
    path("auth/logout", accounts.logout_view),
    path("auth/me", accounts.me),
    path("auth/password", accounts.change_password),
    path("auth/2fa/setup", accounts.totp_setup),
    path("auth/2fa/enable", accounts.totp_enable),
    path("auth/2fa/disable", accounts.totp_disable),
    path("dashboard", integration.dashboard),
    path("scada/overview", scada.overview),
    path("scada/trends", scada.trends),
    path("scada/units/<int:unit_id>/diagnosis", scada.diagnosis),
    path("scada/forecast", scada.forecast),
    path("scada/shift-report", scada.shift_report),
    path("scada/availability", scada.availability),
    path("energy/balance", energy.balance),
    path("energy/report", energy.report),
    path("energy/scada-check", energy.scada_check),
    path("energy/readings/<int:reading_id>/correct", energy.correct_reading),
    path("maintenance/summary", eam.eam_summary),
    path("maintenance/reports", eam.eam_reports),
    path("hr/summary", hr.hr_summary),
    path("access/on-site", access.on_site),
    path("access/summary", access.access_summary),
    path("simulator/faults", simulator.faults),
    path("simulator/faults/<int:fault_id>/stop", simulator.stop_fault),
    # Qurilmalar (OT tarmog'i): shlyuz va turniketlar
    path("gateway/measurements", scada.gateway_ingest),
    path("gateway/access-check", access.device_check),
    path("", include(router.urls)),
]

urlpatterns = [path("api/", include(api))]
