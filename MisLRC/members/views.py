import secrets
import unicodedata
from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.decorators import login_required
from django.contrib.auth.models import User
from django.core.mail import send_mail
from django.core.paginator import Paginator
from django.http import HttpResponse, JsonResponse, HttpResponseForbidden
from django.shortcuts import render, redirect, get_object_or_404
from django.urls import reverse
from django.utils.html import strip_tags

from .forms import LoginForm, RegistroForm, AdminCrearUsuarioForm, AdminEditarLetraForm
from .models import ArchivoLRC, Usuario, RegistroPendiente


def normalizar(texto):
    texto = unicodedata.normalize("NFD", texto.casefold())
    return "".join(c for c in texto if unicodedata.category(c) != "Mn")


def members(request):
    return render(request, 'Inicio.html')


def crear(request):
    return render(request, 'crear.html')


@login_required
def subir(request):
    if request.method == "POST":
        f = request.FILES.get("archivo")
        if f and f.name.lower().endswith(".lrc"):
            ArchivoLRC.objects.create(
                autor=request.user,
                nombre=f.name,
                contenido=f.read().decode("utf-8", errors="replace"),
            )
            return redirect("explorar")
    return render(request, "subir.html")


def explorar(request):
    lista = ArchivoLRC.objects.select_related("autor")
    pagina = Paginator(lista, 10).get_page(request.GET.get("page"))
    return render(request, "explorar.html", {"pagina": pagina})


def reproductores(request):
    return render(request, 'reproductores.html')


def buscar(request):
    q = normalizar(request.GET.get("q", "").strip())
    encontrados = []
    if q:
        ids = [
            pk for pk, nombre in ArchivoLRC.objects.values_list("pk", "nombre")
            if q in normalizar(nombre)
        ][:20]
        encontrados = ArchivoLRC.objects.filter(pk__in=ids)

    return JsonResponse({"resultados": [
        {"nombre": a.nombre, "contenido": a.contenido, "descargar": reverse("descargar", args=[a.pk])}
        for a in encontrados
    ]})


def descargar(request, pk):
    a = get_object_or_404(ArchivoLRC, pk=pk)
    resp = HttpResponse(a.contenido, content_type="text/plain; charset=utf-8")
    resp["Content-Disposition"] = f'attachment; filename="{a.nombre.replace(chr(34), "")}"'
    return resp


def guardar(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "login"}, status=401)
    if request.method != "POST":
        return JsonResponse({"error": "método no permitido"}, status=405)
    nombre = request.POST.get("nombre", "cancion").strip() or "cancion"
    if not nombre.lower().endswith(".lrc"):
        nombre += ".lrc"
    ArchivoLRC.objects.create(
        autor=request.user,
        nombre=nombre,
        contenido=request.POST.get("contenido", "")
    )
    return JsonResponse({"ok": True})


def registro(request):
    if request.user.is_authenticated:
        return redirect("explorar")

    if request.method == "POST":
        form = RegistroForm(request.POST)
        if form.is_valid():
            username = form.cleaned_data["username"]
            email = form.cleaned_data["email"]
            password = form.cleaned_data["password"]

            # Limpiar registros pendientes previos con mismo correo o usuario
            RegistroPendiente.objects.filter(email__iexact=email).delete()
            RegistroPendiente.objects.filter(username__iexact=username).delete()

            token = secrets.token_urlsafe(32)
            pendiente = RegistroPendiente.objects.create(
                username=username,
                email=email,
                password=password,
                token=token
            )

            confirm_url = request.build_absolute_uri(
                reverse("confirmar_correo", args=[token])
            )

            subject = "Confirmación de cuenta en MisLRC"
            mensaje_exacto = (
                "Se está tratando de registrar este correo en MisLRC, si eres tú, "
                "presiona el botón de confirmación debajo, si no eres tú, ignora este mensaje."
            )

            mensaje_texto = (
                f"{mensaje_exacto}\n\n"
                f"Para confirmar tu registro, abre el siguiente enlace en tu navegador:\n"
                f"{confirm_url}\n\n"
                "MisLRC - Letras sincronizadas."
            )

            mensaje_html = f"""
            <div style="font-family:'Segoe UI',sans-serif; background-color:#1a1825; color:#fffffe; padding:30px; border-radius:12px; max-width:550px; margin:0 auto;">
              <h2 style="color:#e8c547; margin-top:0;">Mis<span style="color:#fffffe;">LRC</span></h2>
              <p style="font-size:16px; line-height:1.6; color:#fffffe;">
                {mensaje_exacto}
              </p>
              <div style="margin:28px 0; text-align:center;">
                <a href="{confirm_url}" style="background-color:#e8c547; color:#0f0e17; padding:14px 28px; text-decoration:none; font-weight:bold; font-size:15px; border-radius:8px; display:inline-block;">
                  Confirmar mi cuenta
                </a>
              </div>
              <p style="font-size:13px; color:#a7a9be;">
                Si el botón no funciona, copia y pega este enlace en tu navegador:<br>
                <a href="{confirm_url}" style="color:#e8c547;">{confirm_url}</a>
              </p>
            </div>
            """

            try:
                send_mail(
                    subject=subject,
                    message=mensaje_texto,
                    from_email=getattr(settings, "DEFAULT_FROM_EMAIL", "MisLRC <noreply@mislrc.com>"),
                    recipient_list=[email],
                    html_message=mensaje_html,
                    fail_silently=False,
                )
            except Exception as e:
                # En caso de fallo con backend remoto, registramos en consola
                print(f"Error al enviar correo: {e}")

            return render(request, "registration/registro_enviado.html", {
                "email": email,
                "confirm_url": confirm_url if settings.DEBUG else None
            })
    else:
        form = RegistroForm()

    return render(request, "registration/registro.html", {"form": form})


def confirmar_correo(request, token):
    pendiente = RegistroPendiente.objects.filter(token=token).first()
    if not pendiente:
        return render(request, "registration/confirmacion_invalida.html")

    # Crear la cuenta en auth_user
    user = User.objects.create_user(
        username=pendiente.username,
        email=pendiente.email,
        password=pendiente.password
    )

    # Crear o actualizar en Usuario de members
    Usuario.objects.update_or_create(
        nombre=pendiente.username,
        defaults={
            "correo": pendiente.email,
            "contraseña": pendiente.password
        }
    )

    # Eliminar registro pendiente
    username_creado = pendiente.username
    pendiente.delete()

    return render(request, "registration/confirmacion_exitosa.html", {
        "username": username_creado
    })


def login_usuario(request):
    if request.user.is_authenticated:
        return redirect("explorar")

    error = None
    if request.method == "POST":
        form = LoginForm(request.POST)
        if form.is_valid():
            username = form.cleaned_data["username"].strip()
            email = form.cleaned_data["email"].strip().lower()
            password = form.cleaned_data["password"]

            user = authenticate(request, username=username, password=password)
            if user is not None:
                user_email = (user.email or "").strip().lower()
                usr_obj = Usuario.objects.filter(nombre__iexact=username).first()
                usr_email = (usr_obj.correo or "").strip().lower() if usr_obj else ""

                stored_email = user_email or usr_email

                if stored_email and stored_email == email:
                    login(request, user)
                    next_url = request.GET.get("next") or "explorar"
                    return redirect(next_url)
                elif not stored_email:
                    # Si la cuenta antigua no tenía correo aún, asignamos este correo y permitimos inicio
                    user.email = email
                    user.save(update_fields=["email"])
                    if usr_obj:
                        usr_obj.correo = email
                        usr_obj.save(update_fields=["correo"])
                    login(request, user)
                    next_url = request.GET.get("next") or "explorar"
                    return redirect(next_url)
                else:
                    error = "El correo electrónico introducido no concuerda con el registrado en esta cuenta."
            else:
                error = "Nombre de usuario o contraseña incorrectos."
    else:
        form = LoginForm()

    return render(request, "registration/login.html", {"form": form, "error": error})


def logout_usuario(request):
    logout(request)
    return redirect("members")


# ── PANEL DE ADMINISTRADOR ──

def es_admin(user):
    return user.is_authenticated and (user.is_staff or user.is_superuser)


def panel_admin(request):
    if not request.user.is_authenticated:
        return redirect("login")
    if not (request.user.is_staff or request.user.is_superuser):
        return redirect("explorar")

    form_crear_usuario = AdminCrearUsuarioForm()
    
    # Lista de usuarios combinando auth_user y Usuario
    usuarios_auth = list(User.objects.all().order_by("-date_joined"))
    usuarios_db = {u.nombre.lower(): u for u in Usuario.objects.all()}

    lista_usuarios = []
    for u in usuarios_auth:
        u_info = usuarios_db.get(u.username.lower())
        contraseña_guardada = u_info.contraseña if u_info else "(gestionada por Django)"
        correo_guardado = u.email or (u_info.correo if u_info else "")
        lista_usuarios.append({
            "id": u.id,
            "username": u.username,
            "email": correo_guardado,
            "contraseña": contraseña_guardada,
            "is_superuser": u.is_superuser,
            "is_staff": u.is_staff,
            "aportes_count": u.archivos.count(),
            "date_joined": u.date_joined,
            "es_actual": (u.id == request.user.id),
        })

    letras = ArchivoLRC.objects.select_related("autor").order_by("-creado")

    return render(request, "admin/panel.html", {
        "usuarios": lista_usuarios,
        "letras": letras,
        "form_crear_usuario": form_crear_usuario,
    })


def admin_crear_usuario(request):
    if not es_admin(request.user):
        return HttpResponseForbidden("Acceso restringido a administradores.")

    if request.method == "POST":
        form = AdminCrearUsuarioForm(request.POST)
        if form.is_valid():
            username = form.cleaned_data["username"]
            email = form.cleaned_data["email"]
            password = form.cleaned_data["password"]
            es_admin_flag = form.cleaned_data.get("es_admin", False)

            nuevo_user = User.objects.create_user(
                username=username,
                email=email,
                password=password
            )
            if es_admin_flag:
                nuevo_user.is_staff = True
                nuevo_user.is_superuser = True
                nuevo_user.save()

            Usuario.objects.update_or_create(
                nombre=username,
                defaults={
                    "correo": email,
                    "contraseña": password
                }
            )
            return redirect("panel_admin")
    return redirect("panel_admin")


def admin_eliminar_usuario(request, pk):
    if not es_admin(request.user):
        return HttpResponseForbidden("Acceso restringido.")

    if request.method == "POST":
        target_user = get_object_or_404(User, pk=pk)
        if target_user.id != request.user.id:
            Usuario.objects.filter(nombre__iexact=target_user.username).delete()
            target_user.delete()
    return redirect("panel_admin")


def admin_toggle_admin(request, pk):
    if not (request.user.is_authenticated and request.user.is_superuser):
        return HttpResponseForbidden("Solo superusuarios pueden cambiar roles de administración.")

    if request.method == "POST":
        target_user = get_object_or_404(User, pk=pk)
        if target_user.id != request.user.id:
            target_user.is_staff = not target_user.is_staff
            target_user.is_superuser = not target_user.is_superuser
            target_user.save()
    return redirect("panel_admin")


def admin_editar_letra(request, pk):
    if not es_admin(request.user):
        return HttpResponseForbidden("Acceso restringido.")

    letra = get_object_or_404(ArchivoLRC, pk=pk)
    if request.method == "POST":
        form = AdminEditarLetraForm(request.POST)
        if form.is_valid():
            letra.nombre = form.cleaned_data["nombre"].strip()
            if not letra.nombre.lower().endswith(".lrc"):
                letra.nombre += ".lrc"
            letra.contenido = form.cleaned_data["contenido"]
            letra.save()
            return redirect("panel_admin")
    else:
        form = AdminEditarLetraForm(initial={
            "nombre": letra.nombre,
            "contenido": letra.contenido
        })

    return render(request, "admin/editar_letra.html", {
        "letra": letra,
        "form": form
    })


def admin_eliminar_letra(request, pk):
    if not es_admin(request.user):
        return HttpResponseForbidden("Acceso restringido.")

    if request.method == "POST":
        letra = get_object_or_404(ArchivoLRC, pk=pk)
        letra.delete()
    return redirect("panel_admin")
