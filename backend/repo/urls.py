from django.urls import path, re_path

from . import views

app_name = 'repo'

urlpatterns = [
    # Git Smart HTTP protocol endpoints (`git clone`, `git fetch`, `git pull`, `git push`)
    re_path(
        r'^(?P<slug>[a-z0-9][a-z0-9._-]{0,99})\.git/(?P<git_path>.+)$',
        views.git_http_backend,
        name='git-http',
    ),
    re_path(
        r'^(?P<slug>[a-z0-9][a-z0-9._-]{0,99})\.git$',
        views.git_root_redirect,
        name='git-root',
    ),
    re_path(
        r'^(?P<slug>[a-z0-9][a-z0-9._-]{0,99})\.git/$',
        views.git_root_redirect,
    ),
    # Branded Superuser-only GitHub-style Web UI
    path('', views.repo_list, name='list'),
    path('tokens/', views.token_list, name='tokens'),
    path('tokens/<int:token_id>/revoke/', views.token_revoke, name='token-revoke'),
    path('audit/', views.audit_log, name='audit'),
    path('<slug:slug>/', views.repo_detail, name='detail'),
    path('<slug:slug>/commits/', views.repo_commits, name='commits'),
    path('<slug:slug>/commit/<str:sha>/', views.repo_commit_detail, name='commit-detail'),
    path('<slug:slug>/settings/', views.repo_settings, name='settings'),
    path('<slug:slug>/raw/<path:subpath>', views.repo_raw, name='raw'),
    path('<slug:slug>/tree/<path:subpath>', views.repo_tree, name='tree'),
]
