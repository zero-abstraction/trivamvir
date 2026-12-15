from unittest.mock import patch

from django.core import mail
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .email_service import send_verification
from .models import EmailVerificationToken, User


class EmailVerificationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.registration_data = {
            'email': 'player@example.com',
            'username': 'player123',
            'first_name': 'Test Player',
            'last_name': '',
            'phone_number': '9876543210',
            'password': 'StrongTestPass123!',
        }

    def test_registration_requires_code_before_login(self):
        with (
            patch('users.email_service.secrets.randbelow', return_value=12345),
            patch('users.email_service.send_verification', return_value=True) as send_email,
        ):
            response = self.client.post(
                '/api/users/register/',
                self.registration_data,
                format='json',
            )

        self.assertEqual(response.status_code, 201)
        self.assertNotIn('token', response.data)
        self.assertEqual(
            send_email.call_args.args[:2],
            ('player@example.com', '012345'),
        )

        user = User.objects.get(email='player@example.com')
        verification = EmailVerificationToken.objects.get(user=user, used_at__isnull=True)
        self.assertTrue(verification.verification_code_hash)
        self.assertNotEqual(verification.verification_code_hash, '012345')

        login_response = self.client.post(
            '/api/users/login/',
            {'identifier': 'player@example.com', 'password': 'StrongTestPass123!'},
            format='json',
        )
        self.assertEqual(login_response.status_code, 400)

        invalid_response = self.client.post(
            '/api/users/verify-email/',
            {'email': 'player@example.com', 'code': '999999'},
            format='json',
        )
        self.assertEqual(invalid_response.status_code, 400)

        verified_response = self.client.post(
            '/api/users/verify-email/',
            {'email': 'PLAYER@example.com', 'code': '012345'},
            format='json',
        )
        self.assertEqual(verified_response.status_code, 200)
        self.assertTrue(verified_response.data['token'])
        self.assertTrue(User.objects.get(pk=user.pk).is_email_verified)
        replay_response = self.client.post(
            '/api/users/verify-email/',
            {'email': 'player@example.com', 'code': '012345'},
            format='json',
        )
        self.assertEqual(replay_response.status_code, 400)

        login_response = self.client.post(
            '/api/users/login/',
            {'identifier': 'player@example.com', 'password': 'StrongTestPass123!'},
            format='json',
        )
        self.assertEqual(login_response.status_code, 200)

    @override_settings(
        ACS_CONNECTION_STRING='',
        ACS_SENDER_ADDRESS='',
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    )
    def test_email_has_plain_text_code_and_spam_folder_guidance(self):
        send_verification('player@example.com', '012345')

        sent = mail.outbox[0]
        self.assertIn('012345', sent.body)
        self.assertIn('spam or junk folder', sent.body)
        self.assertIn('012345', sent.alternatives[0][0])
        self.assertIn('spam or junk folder', sent.alternatives[0][0])


class SuperuserAdminTests(TestCase):
    def setUp(self):
        self.regular_user = User.objects.create_user(
            email='regular@example.com',
            username='regularuser',
            password='Password123!',
        )
        self.staff_user = User.objects.create_user(
            email='staffonly@example.com',
            username='staffonly',
            password='Password123!',
            is_staff=True,
            is_superuser=False,
        )
        self.superuser = User.objects.create_superuser(
            email='testadmin@trivamvir.local',
            username='testadmin',
            password='TestAdmin#2026',
            must_change_password=False,
        )

    def test_admin_without_trailing_slash_redirects_to_admin(self):
        resp = self.client.get('/admin', follow=False)
        self.assertEqual(resp.status_code, 301)
        self.assertEqual(resp['Location'], '/admin/')

    def test_only_superusers_can_login_or_access_admin(self):
        # Regular user rejected at /admin/login/
        resp_regular = self.client.post(
            '/admin/login/',
            {'username': 'regular@example.com', 'password': 'Password123!', 'next': '/admin/'},
        )
        self.assertEqual(resp_regular.status_code, 200)
        self.assertContains(resp_regular, 'Only Django superusers can access the admin panel.')

        # Non-superuser staff user ALSO rejected at /admin/login/ and /admin/
        resp_staff = self.client.post(
            '/admin/login/',
            {'username': 'staffonly@example.com', 'password': 'Password123!', 'next': '/admin/'},
        )
        self.assertEqual(resp_staff.status_code, 200)
        self.assertContains(resp_staff, 'Only Django superusers can access the admin panel.')

        self.client.force_login(self.staff_user)
        staff_index = self.client.get('/admin/')
        self.assertEqual(staff_index.status_code, 302)
        self.assertIn('/admin/login/', staff_index['Location'])

    def test_all_database_tables_registered_for_superuser(self):
        from django.apps import apps
        from django.contrib import admin
        from rest_framework.authtoken.models import Token

        registered = set(admin.site._registry.keys())
        unregistered = [
            f'{m._meta.app_label}.{m.__name__}'
            for m in apps.get_models()
            if not m._meta.auto_created and m not in registered and m is not Token
        ]
        self.assertEqual(unregistered, [])

    def test_superuser_login_session_and_full_crud_search(self):
        from sports.models import Sport

        login_resp = self.client.post(
            '/admin/login/',
            {'username': 'testadmin@trivamvir.local', 'password': 'TestAdmin#2026', 'next': '/admin/'},
        )
        self.assertEqual(login_resp.status_code, 302)
        self.assertEqual(login_resp['Location'], '/admin/')

        # Session must persist across requests (EmailOrPhoneBackend.get_user)
        index_resp = self.client.get('/admin/')
        self.assertEqual(index_resp.status_code, 200)
        self.assertContains(index_resp, 'Trivamvir Superuser Admin')
        self.assertContains(index_resp, 'trivamvir_admin.css')
        self.assertContains(index_resp, 'Superuser Only')
        self.assertContains(index_resp, 'Game chat messages')
        self.assertContains(index_resp, 'Venue courts')
        self.assertContains(index_resp, 'Organizer announcements')

        # Add record via /admin/
        add_resp = self.client.post(
            '/admin/sports/sport/add/',
            {'name': 'Ultimate Frisbee', 'is_active': 'on'},
        )
        self.assertEqual(add_resp.status_code, 302)
        sport = Sport.objects.get(name='Ultimate Frisbee')

        # Search record via /admin/
        search_resp = self.client.get('/admin/sports/sport/?q=Ultimate+Frisbee')
        self.assertEqual(search_resp.status_code, 200)
        self.assertContains(search_resp, 'Ultimate Frisbee')

        # Modify record via /admin/
        change_resp = self.client.post(
            f'/admin/sports/sport/{sport.pk}/change/',
            {'name': 'Ultimate Frisbee Pro', 'is_active': 'on'},
        )
        self.assertEqual(change_resp.status_code, 302)
        sport.refresh_from_db()
        self.assertEqual(sport.name, 'Ultimate Frisbee Pro')

        # Delete record via /admin/
        del_resp = self.client.post(
            f'/admin/sports/sport/{sport.pk}/delete/',
            {'post': 'yes'},
        )
        self.assertEqual(del_resp.status_code, 302)
        self.assertFalse(Sport.objects.filter(pk=sport.pk).exists())

        # SupportTicket and UserReport add forms should not block user/reporter fields
        support_add = self.client.post(
            '/admin/support/supportticket/add/',
            {'user': self.regular_user.pk, 'subject': 'Admin Test', 'message': 'Created in admin', 'status': 'open'},
        )
        self.assertEqual(support_add.status_code, 302)

        report_add = self.client.post(
            '/admin/safety/userreport/add/',
            {
                'reporter': self.regular_user.pk,
                'reported_user': self.staff_user.pk,
                'reason': 'spam',
                'description': 'Admin report test',
                'status': 'pending',
            },
        )
        self.assertEqual(report_add.status_code, 302)

    def test_createsuperuser_forces_password_change_on_first_login_only(self):
        import os
        from io import StringIO
        from django.core.management import call_command

        with patch.dict(os.environ, {'DJANGO_SUPERUSER_PASSWORD': 'InitialPass#2026'}):
            call_command(
                'createsuperuser',
                interactive=False,
                email='freshsuper@trivamvir.tech',
                username='freshsuper',
                stdout=StringIO(),
            )

        created_su = User.objects.get(email='freshsuper@trivamvir.tech')
        self.assertTrue(created_su.is_superuser)
        self.assertTrue(created_su.must_change_password)

        # First login lands on admin but must complete password creation before accessing any admin page
        login_resp = self.client.post(
            '/admin/login/',
            {'username': 'freshsuper@trivamvir.tech', 'password': 'InitialPass#2026', 'next': '/admin/'},
        )
        self.assertEqual(login_resp.status_code, 302)

        for blocked_url in ('/admin/', '/admin/sports/sport/', '/admin/users/user/'):
            guard_resp = self.client.get(blocked_url)
            self.assertEqual(guard_resp.status_code, 302)
            self.assertEqual(guard_resp['Location'], '/admin/password_change/')

        setup_page = self.client.get('/admin/password_change/')
        self.assertEqual(setup_page.status_code, 200)
        self.assertContains(setup_page, 'Create New Password')
        self.assertContains(setup_page, 'First-time superuser setup')
        self.assertNotContains(setup_page, 'name="old_password"')

        # Reusing initial password is rejected
        same_pw_resp = self.client.post(
            '/admin/password_change/',
            {'new_password1': 'InitialPass#2026', 'new_password2': 'InitialPass#2026'},
        )
        self.assertEqual(same_pw_resp.status_code, 200)
        self.assertContains(same_pw_resp, 'different from your initial password')

        # Setting a new password clears the flag, keeps session alive, and enters /admin/
        new_pw_resp = self.client.post(
            '/admin/password_change/',
            {'new_password1': 'UpdatedSuper#2026', 'new_password2': 'UpdatedSuper#2026'},
        )
        self.assertEqual(new_pw_resp.status_code, 302)
        self.assertEqual(new_pw_resp['Location'], '/admin/')

        created_su.refresh_from_db()
        self.assertFalse(created_su.must_change_password)
        self.assertTrue(created_su.check_password('UpdatedSuper#2026'))

        dashboard_resp = self.client.get('/admin/')
        self.assertEqual(dashboard_resp.status_code, 200)
        self.assertContains(dashboard_resp, 'Trivamvir Superuser Admin')

        # Subsequent login goes straight to /admin/ without seeing create-new-password again
        self.client.post('/admin/logout/')
        second_login = self.client.post(
            '/admin/login/',
            {'username': 'freshsuper@trivamvir.tech', 'password': 'UpdatedSuper#2026', 'next': '/admin/'},
        )
        self.assertEqual(second_login.status_code, 302)
        self.assertEqual(second_login['Location'], '/admin/')
        self.assertEqual(self.client.get('/admin/').status_code, 200)
