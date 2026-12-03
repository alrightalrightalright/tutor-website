"""List private CalDAV collection URLs for the tutor's own iCloud account."""
import base64
import getpass
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

DAV = "{DAV:}"
CAL = "{urn:ietf:params:xml:ns:caldav}"
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def checked(url):
    parts = urllib.parse.urlsplit(url)
    if parts.scheme != "https" or not (parts.hostname or "").endswith(".icloud.com") or parts.username or parts.password:
        raise ValueError("Unexpected iCloud host")
    return url

def main():
    user = input("Apple Account email: ").strip()
    password = getpass.getpass("Apple app-specific password: ")
    art = base64.b64encode((user + ":" + password).encode()).decode()
    opener = urllib.request.build_opener(NoRedirect)
    def props(url, fields, depth="0"):
        for _ in range(5):
            request = urllib.request.Request(checked(url), method="PROPFIND",
                data=('<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop>' + fields + '</d:prop></d:propfind>').encode(),
                headers={"Authorization": "Basic " + art, "Content-Type": "application/xml", "Depth": depth})
            try:
                with opener.open(request, timeout=20) as response:
                    return url, ET.fromstring(response.read())
            except urllib.error.HTTPError as error:
                if error.code not in (301,302,307,308):
                    raise SystemExit("iCloud returned HTTP " + str(error.code))
                url = checked(urllib.parse.urljoin(url, error.headers["Location"]))
        raise SystemExit("Too many iCloud redirects")
    def follow(base, tree, tag):
        href = tree.find(".//" + tag + "/" + DAV + "href")
        if href is None: raise SystemExit("iCloud did not return the requested collection")
        return checked(urllib.parse.urljoin(base, href.text))
    base, root = props("https://caldav.icloud.com/", "<d:current-user-principal/>")
    base, root = props(follow(base, root, DAV+"current-user-principal"), "<c:calendar-home-set/>")
    base, root = props(follow(base, root, CAL+"calendar-home-set"), "<d:displayname/><d:resourcetype/>", "1")
    for response in root.findall(DAV+"response"):
        if response.find(".//"+CAL+"calendar") is not None:
            href=response.findtext(DAV+"href")
            print(response.findtext(".//"+DAV+"displayname") or "Calendar", checked(urllib.parse.urljoin(base,href)))

if __name__ == "__main__":
    main()
