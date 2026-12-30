"""Smoke tests of the frontend with a synthetic mock API, not real backend tests."""
import unittest
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
BASE='http://127.0.0.1:4173'

class Smoke(unittest.TestCase):
    def setUp(self):
        options=webdriver.ChromeOptions()
        options.add_argument('--headless=new')
        options.add_argument('--window-size=1280,900')
        options.add_argument('--disable-dev-shm-usage')
        self.driver=webdriver.Chrome(options=options)
        self.wait=WebDriverWait(self.driver,15)
    def tearDown(self): self.driver.quit()
    def login(self, password):
        self.driver.get(BASE+'/login')
        self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR,'input[type=email]'))).send_keys('qa@example.invalid')
        self.driver.find_element(By.CSS_SELECTOR,'input[type=password]').send_keys(password)
        self.driver.find_element(By.CSS_SELECTOR,'button[type=submit]').click()
    def test_brand(self):
        self.driver.get(BASE+'/login')
        self.wait.until(EC.text_to_be_present_in_element((By.CSS_SELECTOR,'h1'),'Kine Total'))
        self.assertIn('Kine Total',self.driver.title)
    def test_direct_anonymous_route(self):
        self.driver.get(BASE+'/patients')
        self.wait.until(EC.url_contains('/login'))
    def test_invalid_login(self):
        self.login('incorrecta')
        self.wait.until(EC.visibility_of_element_located((By.CLASS_NAME,'error-msg')))
        self.assertIn('/login',self.driver.current_url)
    def test_synthetic_login_navigation(self):
        self.login('synthetic-lab-only')
        self.wait.until(EC.url_contains('/dashboard'))
        for path in ['/patients','/professionals','/appointments','/calendar','/evolution','/payments','/reports','/treatments','/categories','/messages','/configuration']:
            with self.subTest(path=path):
                self.driver.get(BASE+path)
                self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR,'main h2, main h1')))
                self.assertTrue(self.driver.current_url.endswith(path))
if __name__=='__main__': unittest.main(verbosity=2)
