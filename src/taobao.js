import catalog from './taobaoCatalog.json' with {type:'json'}

// A listing can cover several variants or a whole pack. It is a display
// reference, never a replacement for a plan's model, unitPrice or quantity.
const matches = [
  ['esp32-c3-mini-1', /\bESP32C3MINI1(?:N4|H4)?\b/, /开发板|DEVKIT|底板/],
  ['esp32-c3-supermini', /\bESP32C3\b.*SUPERMINI|SUPERMINI.*ESP32C3\b|\bESP32C3SUPERMINI\b/],
  ['esp32-c3-devkitm', [/\bESP32C3(?:DEVKITM1)?\b/, /开发板|核心板|DEVKITM1/], /ZERO|DEVKITC|WROOM|XIAO|扩展板/],
  ['esp32-s3-zero', /\bESP32S3ZERO\b/],
  ['esp32-cam', /\bESP32CAM\b/, /延长|转接|底板/],
  ['esp32-s3-n16r8', [/\bESP32S3/, /N16R8\b/, /开发板|核心板|DEVKIT/], /摄像|CAM/],
  ['esp32-s3-n8r8', [/\bESP32S3/, /N8R8\b/, /开发板|核心板|DEVKIT/], /摄像|CAM/],
  ['esp32-devkitc', /\bESP32DEVKITC\b|\bESP32 DEVKITC\b/, /底板|扩展板/],
  ['esp32-wroom-board', [/\bESP32(?:WROOM32|DEVKITV1)?\b/, /开发板|核心板|DEVKIT/], /S[23]\b|C[2356]\b|扩展板|底板|DEVKITC|WROOM32[EDU]|CAM|SUPERMINI/],
  ['d1-mini', /\bD1 ?MINI\b/, /扩展板|底板/],
  ['nodemcu', [/NODEMCU/, /ESP8266/], /CP2102|扩展板|底板/],
  ['stm32g030f6p6', /\bSTM32G030F6P6(?:TR)?\b/, /开发板|核心板|最小系统/],
  ['nano', /\bARDUINO ?NANO\b/, /EVERY|BLE|33|328PB|168P|扩展板/],
  ['uno-r3', /\bUNO ?R3\b/, /扩展板|16U2/],
  ['oled-096', [/OLED|SSD1306/, /(?:^|[^\d.])0\.96(?!\d)/], /SH1106|SSD1315|彩色|裸屏|128[X*×]32/],
  ['oled-13', [/OLED|SH1106/, /(?:^|[^\d.])1\.30?(?!\d)/], /彩色|裸屏|128[X*×]32/],
  ['st7789', [/\bST7789V?\b/, /(?:^|[^\d.])1\.30?(?!\d)/], /裸屏/],
  ['dht11', /\bDHT11\b/],
  ['dht22', /\b(?:DHT22|AM2302)\b/],
  ['sht3x', /\b(?:GY)?SHT3[015](?:DIS|D)?\b/, /裸芯片/],
  ['aht20-bmp280', [/\bAHT20\b/, /\bBMP280\b/]],
  ['aht20', /\bAHT20\b/],
  ['bme280', /\bBME280\b/],
  ['hc-sr04', /\bHCSR04\b/],
  ['usb-c-16p', [/TYPEC|USBC/, /16P(?:IN)?\b|16针/, /母座|插座|连接器/], /转接板|立式|贴板/],
  ['usb-c-sealed', [/TYPEC|USBC/, /母座/, /防水|密封圈/], /(?:[3-9]|1\d|2\d)P|数据/],
  ['usblc6', /\bUSBLC62SC6\b/],
  ['smbj5', /\bSMBJ5\.0A\b/],
  ['pptc-1a', [/自恢复|PPTC/, /0805/, /\b6V/, /(?:^|[^\d.])(?:1A|1000MA)\b/]],
  ['pptc-500ma', [/自恢复|PPTC/, /\b6V/, /(?:^|[^\d.])(?:0\.5A|500MA)\b/], /0603|1206/],
  ['pt4115', /\bPT4115\b/, /驱动板|模块/],
  ['ams1117', /\bAMS1117 ?3\.3V?\b/, /模块|SOT89/],
  ['ttp223-module', [/\bTTP223B?\b/, /模块|触摸板/]],
  ['ttp223', /\bTTP223(?:BA6|BA6TD)?\b/, /模块/],
  ['ntc-10k', [/NTC|热敏/, /0603/, /(?:^|[^\d.])10K/, /3950/]],
  ['resistor-0603', [/电阻/, /0603/, /(?:^|[^\d.])(?:1|2\.2|3\.3|4\.7|5\.1|6\.8|10|100)K(?!\d)/], /NTC|热敏|5%/],
  ['capacitor-0805', [/电容/, /0805/, /(?:^|\D)10UF/, /16V/]],
  ['inductor-22uh', [/电感/, /(?:^|[^\d.])22UH/, /(?:^|[^\d.])1A/]],
  ['led-2835-warm', [/2835/, /2700K|暖白/], /灯板|灯带|灯条|[15]W/],
  ['led-2835-white', [/2835/, /6500K|冷白/], /灯板|灯带|灯条|[15]W/],
  ['led-0603', [/0603/, /绿/, /LED|指示灯|灯珠/]],
  ['tact-switch', [/(?:^|\D)6[X*×]6(?!\d)/, /轻触/, /防水|IP67/]],
  ['usb-a-c', [/USBA|A转/, /TYPEC|USBC/, /线/], /延长|母座|转接头/],
  ['usb-cc', [/TYPEC|USBC/, /线/, /双头|双C|C ?转 ?(?:TYPE|USB)?C|C ?TO ?C/], /延长|母座|转接头/],
  ['usb-5v', [/适配器|充电头/, /(?:^|[^\d.])5V/, /(?:^|[^\d.])2A/, /USB/], /USBC|TYPEC/],
  ['hinge-m3', [/转轴/, /阻尼/, /M3\b/]],
  ['m2-screws', [/M2(?![.\d])/, /自攻/, /螺丝|螺钉/]],
  ['thermal-pad', [/导热/, /硅胶/, /(?:^|[^\d.])1MM/]],
  ['dupont', /杜邦线/, /屏蔽线|PH2\.0|转接/],
  ['breadboard', [/面包板/, /400孔|400点/]],
  ['sg90', /\bSG90\b/, /支架|舵盘/],
  ['mg996r', /\bMG996R\b/, /支架|舵盘/],
  ['28byj-48', /\b28BYJ48(?:5V)?\b/, /12V|驱动板/],
  ['nema17', /\bNEMA ?17\b|42BYGH40S|42步进电机/, /驱动|支架/],
  ['ec11-module', [/\bEC11\b/, /模块/]],
  ['ec11', /\bEC11\b/, /模块|旋钮帽/],
  ['soil', [/电容式/, /土壤湿度|土壤水分/]],
  ['pump', [/潜水泵/, /(?:^|[^\d.])[356]V/], /12V/],
  ['ws2812b', [/\bWS2812B\b/, /圆环|灯环|灯圈/]],
  ['tp4056', [/\bTP4056\b/, /模块|充电板/], /MICRO|MINIUSB/],
  ['buzzer', [/有源/, /蜂鸣器/, /(?:^|[^\d.])5V/, /模块/], /高电平/],
  ['relay', [/继电器/, /模块/, /(?:^|\D)5V/, /一路|1路|单路/]]
].map(([id,include,exclude])=>({product:catalog.products[id],patterns:[].concat(include),exclude}))

export function taobaoProduct({name='',model=''}) {
  const text = (name+' '+model).normalize('NFKC').toUpperCase()
    .replace(/[-‐‑–—_]/g,'').replace(/Μ/g,'U').replace(/\s+/g,' ')
    .replace(/(\d) (?=V\b|MA\b|A\b|UH\b|UF\b|KΩ|MM\b)/g,'$1')
  if (/自定义结构件|外壳|保护壳|3D ?打印件|收纳盒/.test(text)) return null
  return matches.find(({patterns,exclude}) =>
    !exclude?.test(text) && patterns.every(pattern=>pattern.test(text)))?.product ?? null
}

export const snapshotDate = catalog.date
