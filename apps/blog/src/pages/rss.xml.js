export async function GET(context) {
	return context.redirect("/es/rss.xml", 301);
}
