import { BlockList } from 'node:net'
import { networkInterfaces } from 'node:os'

const privateIPs = new BlockList()
privateIPs.addSubnet('10.0.0.0', 8)
privateIPs.addSubnet('172.16.0.0', 12)
privateIPs.addSubnet('192.168.0.0', 16)

export function lanNetwork(interfaces = networkInterfaces(), preferred = process.env.BLUEPRINT_LAN_IP) {
  const candidates = Object.entries(interfaces)
    .filter(([name]) => preferred || !/^(utun|tun|tap|wg|docker|veth|tailscale)/i.test(name))
    .flatMap(([, entries]) => entries)
    .filter(ip => ip.family === 'IPv4' && !ip.internal && ip.cidr && privateIPs.check(ip.address))
  const selected = preferred ? candidates.find(ip => ip.address === preferred) : candidates[0]
  if (!selected) throw new Error('没有可用的局域网地址，请检查 Wi-Fi、网线或 BLUEPRINT_LAN_IP。')

  const host = selected.address
  const subnet = new BlockList()
  subnet.addSubnet(host, Number(selected.cidr.split('/')[1]))
  return {
    host,
    guard(req, res, next) {
      const {remoteAddress, localPort} = req.socket
      if (!remoteAddress || !privateIPs.check(remoteAddress) || !subnet.check(remoteAddress) ||
          req.headers.host !== host + ':' + localPort) {
        res.writeHead(403, {'Content-Type':'text/plain; charset=utf-8'})
        return res.end('请从同一局域网通过蓝图地址访问。')
      }
      next()
    }
  }
}
