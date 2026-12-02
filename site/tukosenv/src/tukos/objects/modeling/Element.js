"use strict";
define(["dojo/_base/declare", "dojo/json5", "tukos/objects/BaseClass", "tukos/maths/matrices", "tukos/objects/modeling/isoparametricElementUtils", "tukos/objects/modeling/IntegrationPoint", "tukos/utils"], 
function(declare, JSON5, BaseClass, matrices, isoUtils, IntegrationPoint, utils){
	return declare([BaseClass], {
		/*nodes, // the global nodes indexes of the elements
		optionalNodes, // for nodes beyond the mandatory number of nodes, 
		properties, //optional
		refElt,
		group,*/
		
		dofNodesSolutionCache: {}, nodalCoordinatesCache: {}, elementNodalCoordinatesCache: {},

		constructor: function constructor(args){
			this.inherited(constructor, arguments);
			const self = this, group = this.group,  iPoints = group.integrationPoints;
			this.points = [];
			for (let p = 0; p < iPoints.points.length; p++){
				this.points[p] = new IntegrationPoint({iPoint: p, element: this});
			}
			this.setImposedValues();
		},
		getFromCache: function(property, callback, dependingProperty, dependingPropertyValue){
			if (!this.elementCache){
				this.elementCache = {element: this};
				this.elementCache[property] = callback();
			}else if (!this.elementCache[property] || (dependingProperty && dependingPropertyValue !== this.elementCache[dependingProperty])){
				this.elementCache[property] = callback();
				dependingProperty && (this.elementCache[dependingProperty] = dependingPropertyValue);
			}
			return this.elementCache[property];
		},
		equationsIndexes: function(){
			const self = this, equationsIndexes = [];
			this.nodes.forEach(function(node){
				self.group.globalDofs.forEach(function(globalDof){
					equationsIndexes.push(self.group.global.nodal.equationsIndexes[globalDof][node]);
				});
			});
			return equationsIndexes;
		},
		setImposedValues: function(){
			if (this.group.global.imposedValues){
				const self = this, group = this.group, imposedValues = this.group.global.imposedValues;
				this.imposedValues = [];
				group.globalDofs.forEach(function(dGlobal, dLocal){
					self.nodes.forEach(function(nGlobal, nLocal){
						let imposedValue = (imposedValues[dGlobal] || [])[nGlobal];
						if (imposedValue){
							if (typeof imposedValue === 'string'){
								imposedValues[dGlobal][nGlobal] = imposedValue = Number(imposedValue) || self.group.material.imposedValue(self, nGlobal, JSON5.parse(imposedValue));
							}
							self.imposedValues[dLocal+nLocal*group.ndof] = imposedValue;
						}
					});
				});
				if (this.imposedValues.length === 0){
					this.imposedValues = false;
				}
			}
		},
		elementNodalCoordinates: function(){
			const self = this;
			return this.getFromCache('elementNodalCoordinates', function(){
				const group = self.group, dimension = group.dimension, nodes = self.nodes, nodesLength = nodes.length,  nodalCoordinates = [];
				for (let d = 0; d < dimension; d++){
					nodalCoordinates.push([]);
					for (let n = 0; n < nodesLength; n++){
						nodalCoordinates[d][n] = group.global.nodal.coordinates[group.globalDirections[d]][nodes[n]];
					}
				}
				if (group.globalDirections.length !== group.refEltDimension){
					return group.material.elementNodalCoordinates(self, nodalCoordinates);
				}else{
					return nodalCoordinates;
				}
			});
		},
		nodalDofSolution: function(){
			const self = this, group = this.group, globalSolution = group.global.solution;
			if (globalSolution){
				return this.getFromCache('nodalDofSolution', function(){
					const solutionValues = [], equationsIndexes = self.equationsIndexes();
					self.nodes.forEach(function(nGlobal, nLocal){
						group.globalDofs.forEach(function(dGlobal, dLocal){
							const index = dLocal+nLocal*group.ndof, equationIndex = equationsIndexes[index];
							solutionValues[index] = equationIndex >= 0 ? (globalSolution && globalSolution[equationIndex] || 0.0) : (self.imposedValues ? (self.imposedValues[index] || 0.0) : 0.0);
						});
					});
					return solutionValues;
					}, 'globalSolution', globalSolution);
			}else{
				return undefined;
			}
		},
		contributions: function(mode){
			let contributions = this.points[0].contributions(mode);
			for (let p = 1; p < this.points.length; p++){
				const newContributions = this.points[p].contributions(mode);
				if (mode.matrix)
					contributions.matrix = matrices.skyAdd(contributions.matrix, newContributions.matrix);
				if (mode.rhs && newContributions.rhs){
					newContributions.rhs.forEach(function(contribution, i){
						contributions.rhs[i] += contribution;
					});
				}
			}
			if (this.imposedValues && mode.rhs !== 'unbalanced'){// linear analysis
				const imposedValuesRhs = matrices.skyMultiplyVector(contributions.matrix, utils.vector(contributions.matrix.diagIndexes.length, (x, i) => {return -this.imposedValues[i] ||  0.0}));
				contributions.rhs = imposedValuesRhs.map((x,i) => x + ((contributions.rhs && contributions.rhs[i]) || 0.0));
			}
			return contributions;
		},
		refHValueFromGlobal: function(refH, globalNodalValue){
			return isoUtils.refHValue(refH, this.nodes, globalNodalValue);
		},
		refHValuesFromGlobal: function(refH, globalNodalValues){
			return isoUtils.refHValues(refH, this.nodes, globalNodalValue);
		},
		iPointValueFromGlobal: function(iPoint, globalNodalValue){
			return isoUtils.refHValue(this.refElt[iPoint].refH, this.nodes, globalNodalValue);
		},
		iPointValuesFromGlobal: function(iPoint, globalNodalValues){
			return isoUtils.refHValues(this.refElt[iPoint].refH, this.nodes, globalNodalValues);
		},
		iPointCoordinates: function(iPoint){
			return this.iPointValuesFromGlobal(iPoint, this.group.global.nodal.coordinates);
		},
		refHValuesFromElement: function(refH, dofNodesValues){
			if (this.group.ndof === 1){
				return matrices.dotProduct(dofNodesValues, refH);
			}else{
				let refHValuesArray = [];
				for (let d = 0; d < this.group.ndof; d++){
					let refHValue = 0.0;
					for (let n = 0; n < this.nodes.length; n++){
						refHValue += elementNodalSolution[d+n*this.group.ndof] * refH[n];
					}
					refHValuesArray[d] = iPointSolution;
				}
				return refHValuesArray;
			}
		},
		iPointValuesFromElement: function(iPoint, dofNodesValues){
			return this.refHValuesFromElement(this.refElt[iPoint].refH, dofNodesValues);
		}
	});
});
