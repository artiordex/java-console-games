# 파일명: explorer_fixture.py
# 경로: tests/explorer_fixture.py
# 목적: 같은 창에서 건너온 그림 한 장과 몸짓만으로 탐험 화면을 엶
# 작성자: AI전략팀
# 작성일: 2026-12-29
# 수정일: 2026-12-29

from urllib.parse import urljoin


def launch_explorer(page, area, name="구름이", findings=()):
    assert area in ("kit", "learn", "book")
    ticket = page.evaluate("""({area, name, findings}) => {
        const canvas = document.createElement('canvas')
        canvas.height = canvas.width = 320
        const pen = canvas.getContext('2d')
        pen.fillStyle = '#f0b738'
        pen.beginPath()
        pen.arc(160,160,120,0,Math.PI * 2)
        pen.fill()
        pen.fillStyle = '#33272d'
        pen.fillRect(92,138,16,32)
        pen.fillRect(206,138,16,32)
        const ticket = {
            version:1, area, stamp:'a'.repeat(32), id:1, origin:'b'.repeat(32),
            name, image:canvas.toDataURL('image/png'),
            dance:[{x:0,y:0,angle:0},{x:0,y:-105,angle:25},{x:0,y:0,angle:0}]
        }
        sessionStorage.setItem('ludus.explorer.v1', JSON.stringify(ticket))
        sessionStorage.setItem('ludus.findings.v1:1:' + ticket.origin, JSON.stringify(findings))
        return ticket
    }""", dict(area=area, name=name, findings=list(findings)))
    page.goto(urljoin(page.url, f"/{area}/#explore"))
    return ticket
