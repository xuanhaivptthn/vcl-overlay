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
						const query = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";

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
		target: "esnext", //browsers can handle the latest ES features,
		rollupOptions: {
			input: {
				main: path.resolve(__dirname, "index.html"),
				countdown: path.resolve(__dirname, "countdown.html"),
				ending: path.resolve(__dirname, "ending.html"),
				winner: path.resolve(__dirname, "winner.html"),
			},
		},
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
				codeSplitting: {
					groups: [
						{
							name: "deps/vendor",
							test: /node_modules/,
							priority: 20,
						},
						{
							name: (moduleId) => {
								const module = path
									.relative(process.cwd(), moduleId)
									.replace(".ts", "");

								return module;
							},
							test: /src\/*/,
						},
						{
							name: "deps/polyfill",
							test: /vite(\/*)?/,
						},
					],
				},
				minifyInternalExports: false,
			},
		},
		cssCodeSplit: true,
		minify: false,
	},
});
