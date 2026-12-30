"""Real React -> HTTP API -> PostgreSQL lab; all records are synthetic."""
import json,os,time,unittest,urllib.request,tempfile,pathlib
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait,Select
from selenium.webdriver.support import expected_conditions as EC
BASE='http://127.0.0.1:4173'
API='http://127.0.0.1:3002/api'
def call(method,path,body=None,token=None):
    headers={'Content-Type':'application/json','Origin':BASE,'X-Kine-Request':'1'}
    if token: headers['Cookie']=token
    req=urllib.request.Request(API+path,data=json.dumps(body).encode() if body is not None else None,headers=headers,method=method)
    with urllib.request.urlopen(req,timeout=10) as r:
        data=json.load(r)
        if path=='/auth/login':
            assert 'token' not in data
            data['session']=r.headers['Set-Cookie'].split(';')[0]
        return data
def rut(n):
    nums=list(map(int,reversed(str(n)))); dv=11-sum(a*(2+i%6) for i,a in enumerate(nums))%11
    return str(n)+'-'+('0' if dv==11 else 'K' if dv==10 else str(dv))
def login_api():
    return call('POST','/auth/login',{'email':os.environ['ADMIN_EMAIL'],'password':os.environ['ADMIN_PASSWORD']})['session']
class Clinical(unittest.TestCase):
    def setUp(self):
        self.downloads=tempfile.TemporaryDirectory();self.addCleanup(self.downloads.cleanup)
        options=webdriver.ChromeOptions()
        options.add_experimental_option('prefs',{'download.default_directory':self.downloads.name,'download.prompt_for_download':False,'plugins.always_open_pdf_externally':True})
        options.add_argument('--headless=new');options.add_argument('--window-size=1280,900');options.add_argument('--disable-dev-shm-usage')
        self.driver=webdriver.Chrome(options=options);self.wait=WebDriverWait(self.driver,20)
    def tearDown(self):self.driver.quit()
    def select(self,css): return self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR,css)))
    def login(self,email,password):
        self.driver.get(BASE+'/login')
        self.select('input[type=email]').send_keys(email);self.select('input[type=password]').send_keys(password)
        self.select('button[type=submit]').click()
        self.wait.until(EC.url_contains('/dashboard'))
    def test_anonymous_and_invite(self):
        self.driver.get(BASE+'/patients');self.wait.until(EC.url_contains('/login'))
        self.driver.get(BASE+'/register')
        self.wait.until(EC.text_to_be_present_in_element((By.TAG_NAME,'h2'),'Acceso por invitación'))
    def test_real_patient_roundtrip(self):
        self.login(os.environ['ADMIN_EMAIL'],os.environ['ADMIN_PASSWORD'])
        self.assertIsNone(self.driver.execute_script("return localStorage.getItem('token')"))
        self.driver.get(BASE+'/patients')
        self.wait.until(EC.element_to_be_clickable((By.XPATH,"//button[contains(.,'Nuevo Paciente')]"))).click()
        for key,value in [('RUT del paciente',rut(99000010)),('Nombre','Paciente QA Selenium'),('Apellido','Ficticio'),('AAAA','1990'),('DD','15'),('Teléfono (9 dígitos)','000000000'),('Comuna','Puente Alto')]:
            self.select("input[placeholder='"+key+"']").send_keys(value)
        Select(self.select('form select')).select_by_value('01')
        self.select('form button[type=submit]').click()
        self.wait.until(EC.text_to_be_present_in_element((By.CSS_SELECTOR,'.status-message'),'Paciente creado correctamente'))
        self.driver.refresh()
        self.wait.until(EC.text_to_be_present_in_element((By.CSS_SELECTOR,'table'),'Paciente QA Selenium'))
        records=call('GET','/patients',token=login_api())
        self.assertEqual(sum(1 for p in records if p['firstName']=='Paciente QA Selenium'),1)
    def test_clinical_management(self):
        t=login_api()
        self.login(os.environ['ADMIN_EMAIL'],os.environ['ADMIN_PASSWORD'])
        self.driver.get(BASE+'/professionals')
        self.wait.until(EC.element_to_be_clickable((By.XPATH,"//button[contains(.,'Nuevo Profesional')]"))).click()
        for key,value in [('Nombre','QA'),('Apellido','Invitado'),('RUT (12345678-9)',rut(99000012)),('Correo','invite-selenium@example.invalid'),('Teléfono (9 dígitos)','000000000'),('Dirección','Dirección ficticia')]:
            self.select("input[placeholder='"+key+"']").send_keys(value)
        self.select('form button[type=submit]').click()
        link=self.select('input[aria-label="Enlace de invitación"]').get_attribute('value')
        self.assertIn('#invitation=',link)
        self.assertIn('No se ha enviado un correo automático',self.driver.find_element(By.CSS_SELECTOR,'section[aria-label="Invitación pendiente"]').text)
        row=self.wait.until(EC.visibility_of_element_located((By.XPATH,"//tr[contains(.,'invite-selenium@example.invalid')]")))
        self.assertIn('Invitación pendiente',row.text)
        p=next(x for x in call('GET','/professionals',token=t) if x['correo']=='invite-selenium@example.invalid')
        patient=call('POST','/patients',{'firstName':'QA','lastName':'Informe','rut':rut(99000013),'birthDate':'1990-01-01','phone':'000000000'},t)
        call('POST','/patient-professional/assign',{'patientId':patient['id'],'professionalId':p['id']},t)
        self.driver.get(link)
        pw=os.environ['CLINICIAN_PASSWORD']
        self.select('input[aria-label="Nueva contraseña"]').send_keys(pw)
        self.select('input[aria-label="Repetir contraseña"]').send_keys(pw)
        self.select('button[type=submit]').click()
        self.wait.until(EC.text_to_be_present_in_element((By.CSS_SELECTOR,'[role=status]'),'Cuenta activada'))
        self.wait.until(EC.element_to_be_clickable((By.XPATH,"//button[contains(.,'Cerrar sesión actual e ingresar')]"))).click()
        self.wait.until(EC.url_contains('/login'))
        self.assertEqual(self.select('input[type=email]').get_attribute('value'),'invite-selenium@example.invalid')
        self.select('input[type=password]').send_keys(pw)
        self.select('button[type=submit]').click()
        self.wait.until(EC.url_contains('/dashboard'))
        self.driver.get(BASE+'/reports')
        self.wait.until(EC.element_to_be_clickable((By.XPATH,"//button[contains(.,'Nuevo informe')]"))).click()
        Select(self.select('select[name=patientId]')).select_by_value(patient['id'])
        self.select('input[name=reportName]').send_keys('Informe Selenium QA')
        for key in ['startDate','endDate']:
            self.driver.execute_script("Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(arguments[0],'2027-02-10'); arguments[0].dispatchEvent(new Event('input',{bubbles:true})); arguments[0].dispatchEvent(new Event('change',{bubbles:true}));",self.select('input[name='+key+']'))
        self.select('textarea[name=description]').send_keys('Contenido sintético')
        self.select('form button[type=submit]').click()
        self.wait.until(EC.text_to_be_present_in_element((By.CSS_SELECTOR,'[role=status]'),'Borrador guardado'))
        self.wait.until(EC.element_to_be_clickable((By.XPATH,"//button[contains(.,'Finalizar informe')]"))).click()
        self.driver.switch_to.alert.accept()
        self.wait.until(EC.text_to_be_present_in_element((By.CSS_SELECTOR,'[role=status]'),'Informe finalizado'))
        self.driver.refresh()
        self.wait.until(EC.text_to_be_present_in_element((By.CSS_SELECTOR,'.card-report'),'Finalizado'))
        self.wait.until(EC.element_to_be_clickable((By.XPATH,"//button[contains(.,'Descargar PDF')]"))).click()
        self.wait.until(lambda _:any(pathlib.Path(self.downloads.name).glob('*.pdf')))
        pdf=next(pathlib.Path(self.downloads.name).glob('*.pdf'));self.assertTrue(pdf.read_bytes().startswith(b'%PDF'))
        self.driver.get(BASE+'/appointments')
        self.wait.until(EC.element_to_be_clickable((By.XPATH,"//button[contains(.,'Nueva atención')]"))).click()
        Select(self.select('select[name=patientId]')).select_by_value(patient['id'])
        self.driver.execute_script("Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(arguments[0],'2027-02-14'); arguments[0].dispatchEvent(new Event('input',{bubbles:true})); arguments[0].dispatchEvent(new Event('change',{bubbles:true}));",self.select('input[name=appointmentDate]'))
        Select(self.select('select[name=durationMinutes]')).select_by_value('45')
        self.select('input[name=reason]').send_keys('Atención QA')
        self.select('form button[type=submit]').click()
        self.wait.until(EC.text_to_be_present_in_element((By.CSS_SELECTOR,'[role=status]'),'Atención agendada'))
        self.wait.until(EC.text_to_be_present_in_element((By.CSS_SELECTOR,'.appointment-card'),'09:00 a 09:45'))
        self.driver.refresh()
        # The date filter is reset to today after reload; reselect the synthetic Sunday.
        self.driver.execute_script("Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(arguments[0],'2027-02-14'); arguments[0].dispatchEvent(new Event('input',{bubbles:true})); arguments[0].dispatchEvent(new Event('change',{bubbles:true}));",self.select('input[aria-label="Fecha de consulta"]'))
        self.wait.until(EC.element_to_be_clickable((By.XPATH,"//button[contains(.,'Registrar atención')]"))).click()
        self.select('textarea[name=notes]').send_keys('Evolución QA')
        self.select('textarea[name=treatmentPerformed]').send_keys('Tratamiento QA')
        self.select('textarea[name=followupPlan]').send_keys('Plan QA')
        self.wait.until(EC.element_to_be_clickable((By.XPATH,"//button[contains(.,'Finalizar atención y guardar')]"))).click()
        self.driver.switch_to.alert.accept()
        self.wait.until(EC.text_to_be_present_in_element((By.CSS_SELECTOR,'.appointment-card'),'Completada'))
        self.driver.get(BASE+'/treatments')
        self.wait.until(EC.text_to_be_present_in_element((By.CSS_SELECTOR,'.card-report'),'Tratamiento QA'))
        self.wait.until(EC.element_to_be_clickable((By.XPATH,"//button[contains(.,'Cerrar sesión')]"))).click()
        self.wait.until(EC.url_contains('/login'))
        self.login(os.environ['ADMIN_EMAIL'],os.environ['ADMIN_PASSWORD'])
        self.driver.get(BASE+'/appointments')
        self.driver.execute_script("Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(arguments[0],'2027-02-14'); arguments[0].dispatchEvent(new Event('input',{bubbles:true})); arguments[0].dispatchEvent(new Event('change',{bubbles:true}));",self.select('input[aria-label="Fecha de consulta"]'))
        self.wait.until(EC.element_to_be_clickable((By.XPATH,"//button[contains(.,'Ver ficha / pago')]"))).click()
        self.select('input[name=amount]').send_keys('34900')
        self.wait.until(EC.element_to_be_clickable((By.XPATH,"//button[contains(.,'Registrar pago pendiente')]"))).click()
        self.wait.until(EC.element_to_be_clickable((By.XPATH,"//button[contains(.,'Confirmar pago recibido')]"))).click()
        self.driver.switch_to.alert.accept()
        self.wait.until(EC.text_to_be_present_in_element((By.CSS_SELECTOR,'[role=status]'),'Pago marcado como recibido'))

    def test_mobile_responsive_navigation(self):
        self.login(os.environ['ADMIN_EMAIL'],os.environ['ADMIN_PASSWORD'])
        t=login_api()
        call('POST','/patients',{'rut':rut(99000021),'firstName':'QA','lastName':'Paciente móvil','birthDate':'1990-01-01','phone':'000000000','state':'Puente Alto'},t)
        for width in [320,390,430,768]:
            self.driver.execute_cdp_cmd('Emulation.setDeviceMetricsOverride',{'width':width,'height':844,'deviceScaleFactor':1,'mobile':True})
            self.driver.get(BASE+'/dashboard')
            self.assertEqual(self.driver.execute_script('return window.innerWidth'),width)
            self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR,'.kt-bottom')))
            self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR,'.summary-grid')))
            self.assertFalse(self.driver.find_element(By.CSS_SELECTOR,'.kt-drawer').is_displayed())
            self.assertEqual(self.driver.execute_script("return getComputedStyle(document.querySelector('.kt-drawer')).visibility"),'hidden')
            self.assertLessEqual(self.driver.execute_script('return document.documentElement.scrollWidth'),self.driver.execute_script('return window.innerWidth')+1)
            self.driver.find_element(By.CSS_SELECTOR,'.kt-bottom a[href="/patients"]').click()
            self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR,'.kt-responsive-table tbody tr')))
            self.assertIn('Paciente móvil',self.driver.find_element(By.CSS_SELECTOR,'.kt-responsive-table').text)
            self.assertLessEqual(self.driver.execute_script('return document.documentElement.scrollWidth'),self.driver.execute_script('return window.innerWidth')+1)
            self.driver.find_element(By.CSS_SELECTOR,'.kt-toggle').click()
            drawer=self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR,'.kt-drawer.is-open')))
            box=drawer.rect;self.assertLess(box['width'],width)
            self.assertEqual(self.driver.execute_script('return getComputedStyle(document.querySelector(".kt-drawer")).flexDirection'),'column')
            drawer.find_element(By.CSS_SELECTOR,'a[href="/professionals"]').click()
            self.wait.until(EC.url_contains('/professionals'))
            self.wait.until(EC.invisibility_of_element_located((By.CSS_SELECTOR,'.kt-drawer')))
            self.assertLessEqual(self.driver.execute_script('return document.documentElement.scrollWidth'),self.driver.execute_script('return window.innerWidth')+1)
            self.driver.find_element(By.CSS_SELECTOR,'.kt-bottom a[href="/appointments"]').click()
            self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR,'.kt-agenda-days')))
            self.assertLessEqual(self.driver.execute_script('return document.documentElement.scrollWidth'),self.driver.execute_script('return window.innerWidth')+1)
        self.driver.execute_cdp_cmd('Emulation.clearDeviceMetricsOverride',{})
        self.driver.set_window_size(1280,900)
        self.driver.get(BASE+'/dashboard')
        self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR,'.kt-drawer')))
        self.assertEqual(self.driver.execute_script("return getComputedStyle(document.querySelector('.kt-drawer')).position"),'sticky')
    def test_professional_role_route(self):
        t=login_api(); p=call('POST','/professionals',{'firstName':'QA','lastName':'Profesional','rut':rut(99000011),'correo':'clin-selenium@example.invalid','role':'kinesiologo'},t)
        pw=os.environ['CLINICIAN_PASSWORD'];invite=call('POST','/professionals/'+p['id']+'/invitation',{},t);call('POST','/auth/accept-invitation',{'token':invite['token'],'password':pw})
        self.login('clin-selenium@example.invalid',pw)
        self.driver.get(BASE+'/professionals');self.wait.until(EC.url_contains('/dashboard'))
        new_token=call('POST','/auth/login',{'email':'clin-selenium@example.invalid','password':pw})['session']
        self.assertEqual(call('GET','/patients',token=new_token),[])
if __name__=='__main__':unittest.main(verbosity=2)
