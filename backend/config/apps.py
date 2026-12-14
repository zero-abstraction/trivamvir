"""Custom Django app configs for the config project."""

from django.contrib.admin.apps import AdminConfig


class SuperuserAdminConfig(AdminConfig):
    """Install SuperuserAdminSite as django.contrib.admin.site and register all built-in tables."""

    default_site = 'config.admin_site.SuperuserAdminSite'

    def ready(self):
        super().ready()
        from config.admin_site import register_builtin_models

        register_builtin_models()
