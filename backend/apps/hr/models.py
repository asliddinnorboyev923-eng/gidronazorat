from datetime import date

from django.conf import settings
from django.db import models

CATEGORIES = [("operations", "Ekspluatatsiya va dispetcherlik"), ("maintenance", "Ta'mir xizmati"),
              ("administration", "Ma'muriyat"), ("security", "Qo'riqlash"), ("management", "Rahbariyat")]
QUALIFICATIONS = [
    ("electrical_safety", "Elektr xavfsizligi"),
    ("hydro_unit_repair", "Gidroagregat ta'miri"),
    ("relay_protection", "Rele himoyasi va avtomatika"),
    ("height_work", "Balandlikda ishlash"),
    ("crane", "Yuk ko'tarish mexanizmlari"),
    ("fire_safety", "Yong'in xavfsizligi"),
]
SAFETY_GROUPS = [(g, f"{g} guruh") for g in ["I", "II", "III", "IV", "V"]]


class Department(models.Model):
    name = models.CharField(max_length=120, unique=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Employee(models.Model):
    STATUSES = [("active", "Ishlamoqda"), ("leave", "Ta'tilda"), ("dismissed", "Ishdan bo'shagan")]
    personnel_no = models.CharField("tabel raqami", max_length=12, unique=True)
    full_name = models.CharField(max_length=150)
    department = models.ForeignKey(Department, on_delete=models.PROTECT, related_name="employees")
    position = models.CharField(max_length=120)
    category = models.CharField(max_length=15, choices=CATEGORIES)
    phone = models.CharField(max_length=20, blank=True)
    hire_date = models.DateField()
    status = models.CharField(max_length=10, choices=STATUSES, default="active")
    electrical_safety_group = models.CharField(max_length=3, choices=SAFETY_GROUPS, blank=True)
    hourly_rate = models.DecimalField("soatlik stavka, so'm", max_digits=12, decimal_places=2, default=0)
    user = models.OneToOneField(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                related_name="employee")

    class Meta:
        ordering = ["full_name"]

    def __str__(self):
        return self.full_name

    def valid_qualification(self, kind: str, on: date | None = None) -> bool:
        on = on or date.today()
        return self.qualifications.filter(kind=kind, issued_on__lte=on, expires_on__gte=on).exists()


class Qualification(models.Model):
    """Ruxsatnoma, attestatsiya yoki malaka guvohnomasi."""

    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="qualifications")
    kind = models.CharField(max_length=20, choices=QUALIFICATIONS)
    number = models.CharField("guvohnoma raqami", max_length=40, blank=True)
    issued_on = models.DateField()
    expires_on = models.DateField()

    class Meta:
        ordering = ["expires_on"]

    def status_on(self, on: date | None = None) -> str:
        on = on or date.today()
        if self.expires_on < on:
            return "expired"
        if (self.expires_on - on).days <= 30:
            return "expiring"
        return "valid"


class Vacancy(models.Model):
    title = models.CharField(max_length=120)
    department = models.ForeignKey(Department, on_delete=models.PROTECT)
    category = models.CharField(max_length=15, choices=CATEGORIES)
    opened_on = models.DateField(auto_now_add=True)
    is_open = models.BooleanField(default=True)
    requirements = models.TextField(blank=True)

    class Meta:
        ordering = ["-opened_on"]


class Candidate(models.Model):
    STAGES = [("applied", "Ariza"), ("interview", "Suhbat"), ("offer", "Taklif"), ("hired", "Qabul qilindi"),
              ("rejected", "Rad etildi")]
    vacancy = models.ForeignKey(Vacancy, on_delete=models.CASCADE, related_name="candidates")
    full_name = models.CharField(max_length=150)
    phone = models.CharField(max_length=20, blank=True)
    stage = models.CharField(max_length=10, choices=STAGES, default="applied")
    notes = models.TextField(blank=True)
    employee = models.OneToOneField(Employee, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)


class HROrder(models.Model):
    KINDS = [("hire", "Ishga qabul"), ("transfer", "O'tkazish"), ("dismissal", "Ishdan bo'shatish"),
             ("leave", "Ta'til"), ("discipline", "Intizomiy chora")]
    number = models.CharField(max_length=20, unique=True)
    kind = models.CharField(max_length=12, choices=KINDS)
    employee = models.ForeignKey(Employee, on_delete=models.PROTECT, related_name="orders")
    date = models.DateField()
    text = models.TextField()
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-date", "-id"]


class Shift(models.Model):
    code = models.CharField(max_length=5, unique=True)  # D / N
    name = models.CharField(max_length=40)
    start_time = models.TimeField()
    hours = models.PositiveSmallIntegerField(default=12)

    def __str__(self):
        return self.name


class ShiftAssignment(models.Model):
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="shifts")
    date = models.DateField(db_index=True)
    shift = models.ForeignKey(Shift, on_delete=models.PROTECT)
    replaced_employee = models.ForeignKey(Employee, null=True, blank=True, on_delete=models.SET_NULL,
                                          related_name="replaced_shifts")
    note = models.CharField(max_length=200, blank=True)

    class Meta:
        unique_together = [("employee", "date")]
        ordering = ["date", "shift__start_time"]


class Holiday(models.Model):
    date = models.DateField(unique=True)
    name = models.CharField(max_length=100)


class TimesheetEntry(models.Model):
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="timesheet")
    date = models.DateField(db_index=True)
    first_in = models.DateTimeField(null=True, blank=True)
    last_out = models.DateTimeField(null=True, blank=True)
    worked_hours = models.FloatField(default=0)
    night_hours = models.FloatField(default=0)
    holiday_hours = models.FloatField(default=0)
    overtime_hours = models.FloatField(default=0)
    late_minutes = models.PositiveIntegerField(default=0)
    absent = models.BooleanField(default=False)
    open_session = models.BooleanField(default=False, help_text="Chiqish qayd etilmagan")
    status = models.CharField(max_length=10, choices=[("draft", "Qoralama"), ("approved", "Tasdiqlangan")],
                              default="draft")
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT)
    approved_at = models.DateTimeField(null=True, blank=True)
    note = models.CharField(max_length=200, blank=True)

    class Meta:
        unique_together = [("employee", "date")]
        ordering = ["date", "employee__full_name"]


class DisciplinaryRecord(models.Model):
    KINDS = [("lateness", "Kechikish"), ("absence", "Ishga kelmaslik"), ("violation", "Qoidabuzarlik")]
    MEASURES = [("none", "Chora ko'rilmagan"), ("remark", "Tanbeh"), ("reprimand", "Hayfsan")]
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="discipline")
    date = models.DateField()
    kind = models.CharField(max_length=10, choices=KINDS)
    description = models.CharField(max_length=300)
    measure = models.CharField(max_length=10, choices=MEASURES, default="none")
    auto = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-date"]
