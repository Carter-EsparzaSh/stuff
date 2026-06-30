function doSearch() {
	let research = document.getElementById("research").value.trim();

	if (!research) {
		//alert("Please Input Something to Search!");
		return;
	}

	const query = encodeURIComponent(research);
	window.location.replace("https://www.google.com/search?q=" + query);
}

document.getElementById("search").addEventListener("click", doSearch);

document.getElementById("research").addEventListener("keydown", (e) => {
	if (e.key === "Enter") doSearch();
});
