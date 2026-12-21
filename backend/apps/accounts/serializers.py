from django.contrib.auth import password_validation
from rest_framework import serializers

from apps.core import rbac

from .models import User


class MeSerializer(serializers.ModelSerializer):
    role_label = serializers.CharField(source="get_role_display", read_only=True)
    permissions = serializers.SerializerMethodField()
    employee_id = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id", "username", "full_name", "role", "role_label", "permissions", "totp_enabled",
            "must_change_password", "employee_id",
        ]

    def get_permissions(self, obj):
        return rbac.permissions_for(obj)

    def get_employee_id(self, obj):
        emp = getattr(obj, "employee", None)
        return emp.id if emp else None


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(max_length=256, trim_whitespace=False)


class OtpSerializer(serializers.Serializer):
    code = serializers.RegexField(r"^\d{6}$", error_messages={"invalid": "Kod 6 ta raqamdan iborat bo'lishi kerak."})


class PasswordChangeSerializer(serializers.Serializer):
    old_password = serializers.CharField(max_length=256, trim_whitespace=False)
    new_password = serializers.CharField(max_length=256, trim_whitespace=False)

    def validate(self, attrs):
        user = self.context["request"].user
        if not user.check_password(attrs["old_password"]):
            raise serializers.ValidationError({"old_password": "Joriy parol noto'g'ri."})
        if attrs["old_password"] == attrs["new_password"]:
            raise serializers.ValidationError({"new_password": "Yangi parol eskisidan farq qilishi kerak."})
        password_validation.validate_password(attrs["new_password"], user)
        return attrs


class UserAdminSerializer(serializers.ModelSerializer):
    role_label = serializers.CharField(source="get_role_display", read_only=True)
    password = serializers.CharField(write_only=True, required=False, max_length=256, trim_whitespace=False)
    is_locked = serializers.BooleanField(read_only=True)

    class Meta:
        model = User
        fields = [
            "id", "username", "full_name", "role", "role_label", "phone", "is_active", "totp_enabled",
            "is_locked", "last_login", "must_change_password", "password",
        ]
        read_only_fields = ["totp_enabled", "last_login", "must_change_password"]

    def validate_username(self, value):
        import re

        if not re.fullmatch(r"[a-zA-Z0-9_.-]{3,40}", value):
            raise serializers.ValidationError("Login 3–40 ta lotin harfi, raqam yoki . _ - belgilaridan iborat bo'lsin.")
        return value

    def validate(self, attrs):
        if self.instance is None and not attrs.get("password"):
            raise serializers.ValidationError({"password": "Vaqtinchalik parol kiritilishi shart."})
        if attrs.get("password"):
            candidate = User(username=attrs.get("username", ""), full_name=attrs.get("full_name", ""))
            password_validation.validate_password(attrs["password"], candidate)
        return attrs

    def create(self, validated):
        password = validated.pop("password")
        user = User(**validated)
        user.set_password(password)
        user.must_change_password = True
        user.save()
        return user

    def update(self, instance, validated):
        password = validated.pop("password", None)
        for k, v in validated.items():
            setattr(instance, k, v)
        if password:
            instance.set_password(password)
            instance.must_change_password = True
        instance.save()
        return instance
