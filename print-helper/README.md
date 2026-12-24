# Print helper

Adds a Windows printer for each pen plotter and turns what you print into documents for the
Pen Printer app. It is a separate program from the app and is licensed under the
[MIT license](LICENSE).

## Add a plotter

In PowerShell, from the `windows` folder:

    .\add-plotter.ps1 -Id ax4 -Name 'AX4 Plotter' -Preset ax4

Windows asks for administrator approval. The printer starts on A4; add `-Paper Letter`, `-Paper A3`,
or `-Paper A5` for another size. To remove it again:

    .\remove-plotter.ps1 -Id ax4
