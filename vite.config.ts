import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [
		tailwindcss(),
		{
			name: "rewrite-scenes",
			configureServer(server) {
				server.middlewares.use((req, _res, next) => {
					if (req.url) {
						const pathname = req.url.split("?")[0];
						const query = req.url.includes("?")
							? req.url.slice(req.url.indexOf("?"))
							: "";

						if (pathname === "/countdown") {
							req.url = `/countdown.html${query}`;
						} else if (pathname === "/ending") {
							req.url = `/ending.html${query}`;
						} else if (pathname === "/winner") {
							req.url = `/winner.html${query}`;
						}
					}
					next();
				});
			},
		},
	],
	base: "./",
	build: {
		target: "esnext",
		rolldownOptions: {
			input: {
				main: path.resolve(__dirname, "index.html"),
				countdown: path.resolve(__dirname, "countdown.html"),
				ending: path.resolve(__dirname, "ending.html"),
				winner: path.resolve(__dirname, "winner.html"),
			},
			output: {
				entryFileNames: "assets/[name].js",
				assetFileNames: "assets/[name].[ext]",
				chunkFileNames: "assets/[name].js",
				minifyInternalExports: false,
			},
		},
		cssCodeSplit: true,
		minify: false,
	},
});
