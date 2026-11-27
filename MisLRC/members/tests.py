from django.test import TestCase, Client
from django.urls import reverse
from django.contrib.auth.models import User
from django.core import mail
from .models import ArchivoLRC, Usuario, RegistroPendiente


class MisLRCTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.user = User.objects.create_user(
            username="testuser",
            email="testuser@example.com",
            password="password123"
        )
        self.usuario = Usuario.objects.create(
            nombre="testuser",
            correo="testuser@example.com",
            contraseña="password123"
        )
        self.admin = User.objects.create_superuser(
            username="adminuser",
            email="adminuser@example.com",
            password="adminpassword"
        )
        self.admin_usuario = Usuario.objects.create(
            nombre="adminuser",
            correo="adminuser@example.com",
            contraseña="adminpassword"
        )
        self.archivo = ArchivoLRC.objects.create(
            autor=self.user,
            nombre="Cancion Prueba.lrc",
            contenido="[00:01.00] Primera linea\n[00:05.00] Segunda linea"
        )

    # 1. Registro y confirmación por correo
    def test_registro_envia_correo_y_no_crea_cuenta_inmediata(self):
        resp = self.client.post(reverse("registro"), {
            "username": "nuevousuario",
            "email": "nuevo@example.com",
            "password": "mypassword123",
            "password_confirm": "mypassword123"
        })
        self.assertEqual(resp.status_code, 200)

        # La cuenta aún NO debe existir en User ni Usuario
        self.assertFalse(User.objects.filter(username="nuevousuario").exists())
        self.assertFalse(Usuario.objects.filter(nombre="nuevousuario").exists())

        # Debe existir en RegistroPendiente
        pendiente = RegistroPendiente.objects.filter(username="nuevousuario").first()
        self.assertIsNotNone(pendiente)

        # Se debe haber enviado 1 correo
        self.assertEqual(len(mail.outbox), 1)
        correo_enviado = mail.outbox[0]
        self.assertIn("nuevo@example.com", correo_enviado.to)
        
        # Debe contener la frase exacta solicitada
        frase_exacta = (
            "Se está tratando de registrar este correo en MisLRC, si eres tú, "
            "presiona el botón de confirmación debajo, si no eres tú, ignora este mensaje."
        )
        self.assertIn(frase_exacta, correo_enviado.body)

        # Al confirmar el correo mediante el token, ahora sí se crea la cuenta
        confirm_resp = self.client.get(reverse("confirmar_correo", args=[pendiente.token]))
        self.assertEqual(confirm_resp.status_code, 200)

        # Ahora sí existe en User y Usuario
        creado = User.objects.filter(username="nuevousuario").first()
        self.assertIsNotNone(creado)
        self.assertEqual(creado.email, "nuevo@example.com")
        self.assertTrue(creado.check_password("mypassword123"))

        usr_obj = Usuario.objects.filter(nombre="nuevousuario").first()
        self.assertIsNotNone(usr_obj)
        self.assertEqual(usr_obj.correo, "nuevo@example.com")
        self.assertEqual(usr_obj.contraseña, "mypassword123")

        # El pendiente se eliminó
        self.assertFalse(RegistroPendiente.objects.filter(token=pendiente.token).exists())

    # 2. Inicio de sesión con correo obligatorio
    def test_login_con_correo_correcto(self):
        resp = self.client.post(reverse("login"), {
            "username": "testuser",
            "email": "testuser@example.com",
            "password": "password123"
        })
        self.assertRedirects(resp, reverse("explorar"))

    def test_login_con_correo_incorrecto_falla(self):
        resp = self.client.post(reverse("login"), {
            "username": "testuser",
            "email": "otracosa@example.com",
            "password": "password123"
        })
        self.assertEqual(resp.status_code, 200)
        self.assertIn("El correo electrónico introducido no concuerda", resp.content.decode("utf-8"))

    # 3. Acceso de invitados (sin login)
    def test_invitado_puede_buscar(self):
        resp = self.client.get(reverse("buscar") + "?q=prueba")
        self.assertEqual(resp.status_code, 200)
        data = resp.json()
        self.assertTrue(len(data.get("resultados", [])) > 0)

    def test_invitado_puede_descargar(self):
        resp = self.client.get(reverse("descargar", args=[self.archivo.pk]))
        self.assertEqual(resp.status_code, 200)
        self.assertIn("Primera linea", resp.content.decode("utf-8"))

    def test_invitado_puede_ver_explorar(self):
        resp = self.client.get(reverse("explorar"))
        self.assertEqual(resp.status_code, 200)
        self.assertIn("Cancion Prueba", resp.content.decode("utf-8"))

    def test_invitado_puede_ver_crear(self):
        resp = self.client.get(reverse("crear"))
        self.assertEqual(resp.status_code, 200)

    def test_invitado_no_puede_guardar_en_bd(self):
        resp = self.client.post(reverse("guardar"), {
            "nombre": "prueba.lrc",
            "contenido": "[00:01.00] test"
        })
        self.assertEqual(resp.status_code, 401)

    def test_invitado_no_puede_subir(self):
        resp = self.client.get(reverse("subir"))
        self.assertEqual(resp.status_code, 302)

    # 4. Explorar contiene previsualización de letra
    def test_explorar_contiene_letra_en_template(self):
        resp = self.client.get(reverse("explorar"))
        content = resp.content.decode("utf-8")
        self.assertIn("Primera linea", content)
        self.assertIn("modalTitle", content)
        self.assertIn("modalContent", content)

    # 5. Panel de administración
    def test_panel_admin_requiere_permiso(self):
        # Invitado
        resp = self.client.get(reverse("panel_admin"))
        self.assertRedirects(resp, reverse("login"))

        # Usuario normal autenticado pero no admin es redirigido a explorar
        self.client.login(username="testuser", password="password123")
        resp2 = self.client.get(reverse("panel_admin"))
        self.assertRedirects(resp2, reverse("explorar"))

    def test_admin_puede_acceder_al_panel_y_gestionar(self):
        self.client.login(username="adminuser", password="adminpassword")
        resp = self.client.get(reverse("panel_admin"))
        self.assertEqual(resp.status_code, 200)
        content = resp.content.decode("utf-8")
        self.assertIn("Panel de Administración", content)
        self.assertIn("testuser", content)
        self.assertIn("testuser@example.com", content)

        # Admin crea usuario
        crear_resp = self.client.post(reverse("admin_crear_usuario"), {
            "username": "creadoporadmin",
            "email": "creado@admin.com",
            "password": "securepass123",
            "es_admin": True
        })
        self.assertRedirects(crear_resp, reverse("panel_admin"))
        creado = User.objects.filter(username="creadoporadmin").first()
        self.assertIsNotNone(creado)
        self.assertTrue(creado.is_staff)

        # Admin edita letra
        edit_resp = self.client.post(reverse("admin_editar_letra", args=[self.archivo.pk]), {
            "nombre": "Cancion Editada.lrc",
            "contenido": "[00:02.00] Contenido modificado"
        })
        self.assertRedirects(edit_resp, reverse("panel_admin"))
        self.archivo.refresh_from_db()
        self.assertEqual(self.archivo.nombre, "Cancion Editada.lrc")
        self.assertEqual(self.archivo.contenido, "[00:02.00] Contenido modificado")

        # Admin elimina letra
        del_resp = self.client.post(reverse("admin_eliminar_letra", args=[self.archivo.pk]))
        self.assertRedirects(del_resp, reverse("panel_admin"))
        self.assertFalse(ArchivoLRC.objects.filter(pk=self.archivo.pk).exists())
