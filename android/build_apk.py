"""Baut die Android-App von Chaoten Cars ohne Android Studio.
Nutzt nur build-tools und platform aus dem Android-SDK (Ordner SDK unten) und das installierte JDK.
Aufruf:  python android/build_apk.py   (vorher npm run build, damit dist/ aktuell ist)"""
import os, shutil, subprocess, sys, zipfile, glob
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SDK = os.environ.get('CHAOTEN_SDK', r'G:\android-sdk')
BT = glob.glob(os.path.join(SDK, 'build-tools', '*'))[0]
PLAT = glob.glob(os.path.join(SDK, 'platforms', '*'))[0]
ANDROID_JAR = os.path.join(PLAT, 'android.jar')
JDK = os.environ.get('JAVA_HOME') or r'C:\Program Files\Java\jdk-21.0.12.1'
OUT = os.path.join(HERE, 'build')
APK = os.path.join(ROOT, 'ChaotenCars.apk')

def run(*a):
    print('>', ' '.join(a)); subprocess.run(a, check=True)

def tool(name):
    for ext in ('.exe', '.bat', ''):
        p = os.path.join(BT, name + ext)
        if os.path.exists(p): return p
    p = os.path.join(BT, 'lib', name + '.jar')
    return p

shutil.rmtree(OUT, ignore_errors=True)
os.makedirs(OUT)

# 1) Symbol: oranger Kreis mit Reifen und "CC", im Code gezeichnet
res = os.path.join(OUT, 'res')
for name, size in (('mipmap-mdpi', 48), ('mipmap-hdpi', 72), ('mipmap-xhdpi', 96), ('mipmap-xxhdpi', 144), ('mipmap-xxxhdpi', 192)):
    S = 512
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse((16, 16, S - 16, S - 16), fill=(226, 163, 58), outline=(30, 20, 12), width=22)
    d.ellipse((96, 96, S - 96, S - 96), fill=(42, 29, 20))
    d.ellipse((150, 150, S - 150, S - 150), fill=(120, 110, 100))
    for i in range(8):
        import math
        a = i * math.pi / 4
        x, y = S / 2 + math.cos(a) * 140, S / 2 + math.sin(a) * 140
        d.ellipse((x - 18, y - 18, x + 18, y + 18), fill=(70, 60, 50))
    try: f = ImageFont.truetype('arialbd.ttf', 150)
    except Exception: f = ImageFont.load_default()
    d.text((S / 2, S / 2), 'CC', fill=(181, 64, 28), font=f, anchor='mm', stroke_width=8, stroke_fill=(30, 20, 12))
    os.makedirs(os.path.join(res, name))
    im.resize((size, size), Image.LANCZOS).save(os.path.join(res, name, 'icon.png'))

# 2) Ressourcen übersetzen und mit Manifest und Spiel (assets/www) zur APK verbinden
flat = os.path.join(OUT, 'res.zip')
run(tool('aapt2'), 'compile', '--dir', res, '-o', flat)
assets = os.path.join(OUT, 'assets')
shutil.copytree(os.path.join(ROOT, 'dist'), os.path.join(assets, 'www'), ignore=shutil.ignore_patterns('*.apk'))
unsigned = os.path.join(OUT, 'app-unsigned.apk')
run(tool('aapt2'), 'link', '-o', unsigned, '-I', ANDROID_JAR, '--manifest', os.path.join(HERE, 'AndroidManifest.xml'),
    '-A', assets, flat, '--min-sdk-version', '24', '--target-sdk-version', '34', '--auto-add-overlay')

# 3) Java übersetzen und in Dalvik-Code umwandeln
classes = os.path.join(OUT, 'classes'); os.makedirs(classes)
srcs = glob.glob(os.path.join(HERE, 'src', '**', '*.java'), recursive=True)
run(os.path.join(JDK, 'bin', 'javac'), '--release', '8', '-g:none', '-cp', ANDROID_JAR, '-d', classes, '-nowarn', *srcs)
dexdir = os.path.join(OUT, 'dex'); os.makedirs(dexdir)
cls = glob.glob(os.path.join(classes, '**', '*.class'), recursive=True)
run(os.path.join(JDK, 'bin', 'java'), '-cp', os.path.join(BT, 'lib', 'd8.jar'), 'com.android.tools.r8.D8',
    '--min-api', '24', '--lib', ANDROID_JAR, '--output', dexdir, *cls)
with zipfile.ZipFile(unsigned, 'a') as z:
    z.write(os.path.join(dexdir, 'classes.dex'), 'classes.dex')

# 4) ausrichten und signieren (eigener Schlüssel, liegt neben dem Skript und bleibt gleich, damit Updates passen)
aligned = os.path.join(OUT, 'app-aligned.apk')
run(tool('zipalign'), '-f', '-p', '4', unsigned, aligned)
ks = os.path.join(HERE, 'chaoten.keystore')
if not os.path.exists(ks):
    run(os.path.join(JDK, 'bin', 'keytool'), '-genkeypair', '-keystore', ks, '-storepass', 'chaoten', '-keypass', 'chaoten',
        '-alias', 'chaoten', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Chaoten Cars')
run(os.path.join(JDK, 'bin', 'java'), '-jar', os.path.join(BT, 'lib', 'apksigner.jar'), 'sign', '--ks', ks,
    '--ks-pass', 'pass:chaoten', '--key-pass', 'pass:chaoten', '--out', APK, aligned)
# zum Herunterladen aufs Handy auch über den Spielserver anbieten: http://<PC>:8787/ChaotenCars.apk
shutil.copy(APK, os.path.join(ROOT, 'dist', 'ChaotenCars.apk'))
print('FERTIG:', APK, os.path.getsize(APK) // 1024, 'KB')
